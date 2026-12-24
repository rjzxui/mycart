import { getDatabase } from "./database";

function normalized(value) {
  return String(value || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export async function persistVendorOffer(product, providedDb = null) {
  const db = providedDb || await getDatabase();
  const variant = product.variant || "default";
  const model = product.model || product.sku || product.name;
  const manufacturerId = product.gtin || product.mpn;
  const matchKey = manufacturerId
    ? `id|${normalized(manufacturerId)}|${normalized(variant)}`
    : `title|${normalized(model)}|${normalized(variant)}`;
  const vendor = await db.get(
    "INSERT INTO vendors (name, hostname, adapter) VALUES (?, ?, ?) ON CONFLICT (hostname) DO UPDATE SET name = EXCLUDED.name RETURNING id",
    [product.store, product.hostname, product.platform || "playwright"]
  );
  const canonical = await db.get(
    `INSERT INTO products (canonical_name, brand, model, variant_key, category, image_url, match_key)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (match_key) DO UPDATE SET canonical_name = EXCLUDED.canonical_name,
       image_url = COALESCE(EXCLUDED.image_url, products.image_url)
     RETURNING id`,
    [product.name, product.brand, model, variant, product.category || "peripherals", product.image || null, matchKey]
  );
  const offer = await db.get(
    `INSERT INTO offers (product_id, vendor_id, product_url, vendor_sku, variant_label, price, availability, last_checked_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, NOW())
     ON CONFLICT (vendor_id, product_url) DO UPDATE SET price = EXCLUDED.price,
       availability = EXCLUDED.availability, last_checked_at = NOW(), variant_label = EXCLUDED.variant_label
     RETURNING id`,
    [canonical.id, vendor.id, product.url, product.sku, variant, product.price, product.availability]
  );
  await db.run(
    `INSERT INTO price_history (offer_id, price, availability)
     VALUES (?, ?, ?)
     ON CONFLICT (offer_id, observed_on)
     DO UPDATE SET price = EXCLUDED.price, availability = EXCLUDED.availability, observed_at = NOW()`,
    [offer.id, product.price, product.availability]
  );
  return { productId: canonical.id, offerId: offer.id };
}

export async function getProductComparisons({ search = "", category = "", sort = "lowest" } = {}) {
  const db = await getDatabase();
  const sortSql = {
    lowest: "lowest_available_price ASC NULLS LAST, p.canonical_name ASC",
    name: "p.canonical_name ASC",
    offers: "offer_count DESC, p.canonical_name ASC",
  }[sort] || "lowest_available_price ASC NULLS LAST, p.canonical_name ASC";
  return db.all(`
    SELECT p.id, p.canonical_name AS name, p.brand, p.model, p.variant_key,
      p.image_url AS image,
      p.category, COUNT(o.id)::integer AS offer_count,
      json_agg(json_build_object('vendor', v.name, 'url', o.product_url,
        'price', o.price, 'availability', o.availability, 'checkedAt', o.last_checked_at)
        ORDER BY o.price ASC) FILTER (WHERE o.id IS NOT NULL) AS offers,
      MIN(o.price) FILTER (WHERE o.availability = 'in_stock') AS lowest_available_price
    FROM products p
    LEFT JOIN offers o ON o.product_id = p.id
    LEFT JOIN vendors v ON v.id = o.vendor_id
    WHERE ($1 = '' OR p.category = $1)
      AND ($2 = '' OR p.canonical_name ILIKE '%' || $2 || '%'
        OR COALESCE(p.brand, '') ILIKE '%' || $2 || '%'
        OR COALESCE(p.model, '') ILIKE '%' || $2 || '%')
    GROUP BY p.id ORDER BY ${sortSql}`, [category, search]);
}

export async function getProductComparison(productId) {
  const db = await getDatabase();
  const product = await db.get(
    "SELECT id, canonical_name AS name, brand, model, variant_key, category, image_url AS image FROM products WHERE id = ?",
    [productId]
  );
  if (!product) return null;
  product.offers = await db.all(
    `SELECT o.id, v.name AS vendor, o.product_url AS url, o.price, o.availability,
       o.last_checked_at AS checked_at
     FROM offers o JOIN vendors v ON v.id = o.vendor_id
     WHERE o.product_id = ? ORDER BY o.price ASC NULLS LAST`,
    [productId]
  );
  product.history = await db.all(
    `SELECT ph.observed_on AS date, v.name AS vendor, ph.price, ph.availability
       FROM price_history ph JOIN offers o ON o.id = ph.offer_id
       JOIN vendors v ON v.id = o.vendor_id
      WHERE o.product_id = ? ORDER BY ph.observed_on ASC, v.name ASC`,
    [productId]
  );
  return product;
}
