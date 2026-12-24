import { getDatabase } from "./database.js";
import { normalizeProductImages } from "./productImage.js";

function errorMessage(error) {
  return error?.message || String(error || "Unknown scraping error");
}

function errorDetails(error) {
  const details = error?.stack || errorMessage(error);
  return String(details).slice(0, 8000);
}

export async function recordScrapeError({
  runId = null,
  productId = null,
  source,
  product = null,
  error,
  db: providedDb = null,
}) {
  try {
    const db = providedDb || (await getDatabase());
    let context = product;
    if (!context && productId) {
      context = await db.get(
        `SELECT d.transid, d.website, d.name, d.image, d.link,
          (SELECT price FROM dataprice WHERE dataid = d.transid ORDER BY id DESC LIMIT 1) AS current_price
         FROM data d WHERE d.transid = ?`,
        [productId]
      );
    }

    const result = await db.run(
      `INSERT INTO scrape_logs
        (run_id, product_id, source, website, product_name, product_image_url,
         product_url, current_price, error_message, error_details, occurred_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        runId,
        productId || context?.transid || null,
        source || "unknown",
        context?.website || null,
        context?.name || null,
        context?.image || null,
        context?.link || null,
        context?.current_price ?? null,
        errorMessage(error),
        errorDetails(error),
        new Date().toISOString(),
      ]
    );
    return result.lastID;
  } catch (loggingError) {
    console.error("Could not persist scrape error:", loggingError?.message || loggingError);
    return null;
  }
}

export async function getScrapeErrors(limit = 200) {
  const safeLimit = Math.min(Math.max(Number(limit) || 200, 1), 500);
  const logs = await (await getDatabase()).all(
    `SELECT l.id, l.run_id, COALESCE(l.product_id, o.product_id) AS product_id,
      COALESCE(l.source, 'daily-worker') AS source,
      COALESCE(l.website, v.name) AS website,
      COALESCE(l.product_name, p.canonical_name) AS product_name,
      COALESCE(l.product_image_url, p.image_url) AS product_image_url,
      COALESCE(l.product_url, o.product_url) AS product_url,
      COALESCE(l.current_price, o.price) AS current_price,
      COALESCE(l.error_message, l.message) AS error_message,
      COALESCE(l.error_details, l.details::text) AS error_details,
      l.occurred_at
     FROM scrape_logs l
     LEFT JOIN offers o ON o.id = l.offer_id
     LEFT JOIN products p ON p.id = o.product_id
     LEFT JOIN vendors v ON v.id = l.vendor_id
     ORDER BY l.id DESC
     LIMIT ?`,
    [safeLimit]
  );
  return normalizeProductImages(logs, "product_image_url");
}

