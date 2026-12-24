import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createPgPool } from "../../src/app/lib/pgPool.mjs";
import { discoverStoreProducts, scrapeProduct } from "./adapter.mjs";

const stores = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "stores.json"), "utf8"));
const normalize = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

async function saveOffer(client, vendorId, product) {
  const variant = product.variant || "default";
  const model = product.model || product.name;
  const manufacturerId = product.gtin || product.mpn;
  const matchKey = manufacturerId
    ? `id|${normalize(manufacturerId)}|${normalize(variant)}`
    : `title|${normalize(model)}|${normalize(variant)}`;
  const canonical = await client.query(
    `INSERT INTO products (canonical_name, brand, model, variant_key, category, image_url, match_key)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     ON CONFLICT (match_key) DO UPDATE SET canonical_name = EXCLUDED.canonical_name,
       image_url = COALESCE(EXCLUDED.image_url, products.image_url)
     RETURNING id`,
    [product.name, product.brand || null, model, variant, product.category || "peripherals", product.image || null, matchKey]
  );
  const offer = await client.query(
    `INSERT INTO offers (product_id, vendor_id, product_url, vendor_sku, variant_label, price, availability, last_checked_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
     ON CONFLICT (vendor_id, product_url) DO UPDATE SET product_id = EXCLUDED.product_id,
       vendor_sku = EXCLUDED.vendor_sku, variant_label = EXCLUDED.variant_label,
       price = EXCLUDED.price, availability = EXCLUDED.availability, last_checked_at = NOW()
     RETURNING id`,
    [canonical.rows[0].id, vendorId, product.url, product.sku || null, variant, product.price, product.availability]
  );
  await client.query(
    `INSERT INTO price_history (offer_id, price, availability)
     VALUES ($1, $2, $3)
     ON CONFLICT (offer_id, observed_on)
     DO UPDATE SET price = EXCLUDED.price, availability = EXCLUDED.availability, observed_at = NOW()`,
    [offer.rows[0].id, product.price, product.availability]
  );
  return offer.rows[0].id;
}

export async function runDailyUpdate({ databaseUrl = null } = {}) {
  const pool = await createPgPool({ max: 2, connectionString: databaseUrl });
  const lockClient = await pool.connect();
  try {
    const lock = await lockClient.query("SELECT pg_try_advisory_lock(hashtext('mycart:daily-price-refresh')) AS acquired");
    if (!lock.rows[0]?.acquired) {
      console.info("Another MyCart price worker already holds the daily lock.");
      return { stores: 0, products: 0, errors: 0, skipped: true };
    }
    let storeCount = 0;
    let productCount = 0;
    let errorCount = 0;
    for (const store of stores) {
      let runId = null;
      let vendorId = null;
      storeCount += 1;
      try {
      const vendorResult = await pool.query(
        `INSERT INTO vendors (name, hostname, adapter) VALUES ($1, $2, $3)
         ON CONFLICT (hostname) DO UPDATE SET name = EXCLUDED.name, adapter = EXCLUDED.adapter
         RETURNING id`,
        [store.name, store.hostname, store.platform]
      );
      vendorId = vendorResult.rows[0].id;
      const runResult = await pool.query(
        "INSERT INTO scrape_runs (vendor_id, status) VALUES ($1, 'running') RETURNING id",
        [vendorId]
      );
      runId = runResult.rows[0].id;
      let seen = 0;
      let updated = 0;
      const errors = [];
      let listing = [];
      try {
        listing = await discoverStoreProducts(store);
        seen += listing.length;
      } catch (error) {
        errors.push({ message: error.message, url: `https://${store.hostname}/` });
      }
      for (const product of listing) {
        try {
          await saveOffer(pool, vendorId, product);
          updated += 1;
        } catch (error) {
          errors.push({ message: error.message, url: product.url });
        }
      }

      // Refresh previously tracked URLs that were not included in the public listing response.
      const existing = await pool.query("SELECT id, product_url FROM offers WHERE vendor_id = $1", [vendorId]);
      const discoveredUrls = new Set(listing.map((product) => product.url));
      for (const offer of existing.rows) {
        if (discoveredUrls.has(offer.product_url)) continue;
        try {
          const product = await scrapeProduct(offer.product_url);
          await saveOffer(pool, vendorId, { ...product, category: store.category });
          updated += 1;
        } catch (error) {
          errors.push({ message: error.message, url: offer.product_url, offerId: offer.id });
        }
      }

      for (const entry of errors) {
        await pool.query(
          `INSERT INTO scrape_logs (run_id, vendor_id, offer_id, message, details)
           VALUES ($1, $2, $3, $4, $5::jsonb)`,
          [runId, vendorId, entry.offerId || null, entry.message, JSON.stringify({ url: entry.url })]
        );
      }
      const status = errors.length === 0 ? "success" : updated ? "partial" : "failed";
      await pool.query(
        `UPDATE scrape_runs SET status = $2, finished_at = NOW(), products_seen = $3,
           products_updated = $4, error = $5 WHERE id = $1`,
        [runId, status, seen, updated, errors.length ? `${errors.length} scrape error(s)` : null]
      );
      productCount += updated;
      errorCount += errors.length;
      console.info(`${store.name}: ${updated} offers updated; ${errors.length} errors (${status}).`);
      } catch (error) {
        errorCount += 1;
        console.error(`${store.name}: store run failed; continuing to next store:`, error?.message || error);
        try {
          if (runId) {
            await pool.query(
              `UPDATE scrape_runs SET status = 'failed', finished_at = NOW(), error = $2
               WHERE id = $1`,
              [runId, String(error?.message || error).slice(0, 2000)]
            );
          } else if (vendorId) {
            await pool.query(
              `INSERT INTO scrape_runs (vendor_id, status, finished_at, error)
               VALUES ($1, 'failed', NOW(), $2)`,
              [vendorId, String(error?.message || error).slice(0, 2000)]
            );
          } else {
            await pool.query(
              `INSERT INTO scrape_runs (vendor_id, status, finished_at, error)
               VALUES ($1, 'failed', NOW(), $2)`,
              [vendorId, String(error?.message || error).slice(0, 2000)]
            );
          }
          await pool.query(
            `INSERT INTO scrape_logs (run_id, vendor_id, level, message, details)
             VALUES ($1, $2, 'error', $3, $4::jsonb)`,
            [runId, vendorId, String(error?.message || error).slice(0, 2000), JSON.stringify({ hostname: store.hostname })]
          );
        } catch (logError) {
          console.error(`${store.name}: could not record failure:`, logError?.message || logError);
        }
      }
    }
    return { stores: storeCount, products: productCount, errors: errorCount };
  } finally {
    lockClient.release();
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const summary = await runDailyUpdate();
  console.info("Daily scrape summary:", JSON.stringify(summary));
}
