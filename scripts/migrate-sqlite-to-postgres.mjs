import { access } from "node:fs/promises";
import path from "node:path";
import sqlite3 from "sqlite3";
import { open } from "sqlite";
import { createPgPool } from "../src/app/lib/pgPool.mjs";

function toPostgresTimestamp(value) {
  const raw = String(value).trim();

  const match = raw.match(
    /^(\d{1,2})\/(\d{1,2})\/(\d{4}),?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)$/i
  );

  if (match) {
    const [, d, m, y, h, min, sec = "00", period] = match;

    const day = Number(d);
    const month = Number(m);
    let hour = Number(h);

    if (hour < 1 || hour > 12) throw new Error(`Invalid date: ${raw}`);

    if (period.toLowerCase() === "pm" && hour !== 12) hour += 12;
    if (period.toLowerCase() === "am" && hour === 12) hour = 0;

    const check = new Date(Date.UTC(Number(y), month - 1, day));

    if (
      check.getUTCFullYear() !== Number(y) ||
      check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== day
    ) {
      throw new Error(`Invalid date: ${raw}`);
    }

    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}T${String(hour).padStart(2, "0")}:${min}:${sec}+05:30`;
  }

  const parsed = new Date(raw);

  if (Number.isNaN(parsed.getTime())) {
    throw new Error(`Unsupported legacy date: ${raw}`);
  }

  return parsed.toISOString();
}

const sourceFile = path.resolve(process.argv[2] || "collection.db");
await access(sourceFile);
const source = await open({ filename: sourceFile, driver: sqlite3.Database, mode: sqlite3.OPEN_READONLY });
const pool = await createPgPool({ max: 1 });
const client = await pool.connect();

try {
  const completed = await client.query("SELECT 1 FROM public.data_migrations WHERE name = $1", ["sqlite-collection-v1"]);
  if (completed.rowCount) throw new Error("The SQLite migration marker already exists; refusing to import twice.");

  const products = await source.all("SELECT transid, website, name, image, link FROM data ORDER BY transid");
  const prices = await source.all("SELECT dataid, date, price FROM dataprice ORDER BY dataid, rowid");
  const sourceSettings = await source.get("SELECT notification_email, cron_interval_hours, cron_enabled FROM app_settings WHERE id = 1").catch(() => null);

  await client.query("BEGIN");
  let imported = 0;
  for (const product of products) {
    await client.query(
      `INSERT INTO public.data (transid, website, name, image, link)
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (link) DO UPDATE SET website = EXCLUDED.website,
         name = EXCLUDED.name, image = EXCLUDED.image`,
      [product.transid, product.website, product.name, product.image, product.link]
    );
  }
  const productIds = new Set(products.map((product) => product.transid));
  for (const price of prices) {
    if (!productIds.has(price.dataid)) continue;
    await client.query(
      "INSERT INTO public.dataprice (dataid, date, price) VALUES ($1, $2, $3)",
      [price.dataid, toPostgresTimestamp(price.date), price.price]
    );
    imported += 1;
  }
  if (sourceSettings) {
    await client.query(
      `UPDATE public.app_settings SET notification_email = $1,
        cron_interval_hours = $2, cron_enabled = $3, updated_at = NOW() WHERE id = 1`,
      [sourceSettings.notification_email || "", Math.min(24, Math.max(1, Number(sourceSettings.cron_interval_hours) || 24)), Boolean(sourceSettings.cron_enabled)]
    );
  }
  await client.query("SELECT setval(pg_get_serial_sequence('public.data', 'transid'), GREATEST(COALESCE((SELECT MAX(transid) FROM public.data), 1), 1), EXISTS (SELECT 1 FROM public.data))");
  await client.query("SELECT setval(pg_get_serial_sequence('public.dataprice', 'id'), GREATEST(COALESCE((SELECT MAX(id) FROM public.dataprice), 1), 1), EXISTS (SELECT 1 FROM public.dataprice))");
  await client.query(
    "INSERT INTO public.data_migrations (name, imported_rows) VALUES ($1, $2)",
    ["sqlite-collection-v1", products.length + imported]
  );
  await client.query("COMMIT");
  console.info(JSON.stringify({ importedProducts: products.length, importedPriceRows: imported }));
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  throw error;
} finally {
  client.release();
  await pool.end();
  await source.close();
}
