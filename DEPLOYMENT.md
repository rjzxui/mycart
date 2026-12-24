# Production deployment

The application uses Vercel for Next.js, Railway Cron for one-shot scraping,
and Supabase PostgreSQL. Vercel does not run the persistent scraper daemon.

## 1. Supabase PostgreSQL

1. Create a Supabase project and set a strong database password.
2. In **Connect**, copy the transaction pooler URI (port `6543`) for Vercel.
   Copy the direct URI (port `5432`) for Railway if its network can reach the
   Supabase IPv6 endpoint. If Railway is IPv4-only, use the Supabase session
   pooler URI (port `5432`) for the worker; session mode preserves the
   session-level PostgreSQL advisory lock.
3. Back up any existing target database before applying the migration. The SQL
   uses `CREATE TABLE IF NOT EXISTS`; it does not drop or truncate production
   tables. Inspect a pre-existing table with the same name and schema before
   continuing.
4. Apply the migration from a trusted machine using the direct or session
   connection string:

   ```bash
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f migrations/20261224000000_create_catalog_and_tracker.sql
   ```

5. If importing the old local SQLite tracker, first take the target backup,
   then set `DATABASE_URL` to the target and run:

   ```bash
   node scripts/migrate-sqlite-to-postgres.mjs collection.db
   ```

   The import is transactional and uses a one-time marker. It retains legacy
   tracker records and price history; the encrypted mail password is omitted.
   Do not run it against a database that already has the import marker.

## 2. Vercel website

Import the GitHub repository in Vercel, use the repository root, and select
Next.js. Set Node.js 22.x and deploy a preview before production. Add these
server-side variables to the intended Vercel environments:

| Variable | Value |
| --- | --- |
| `PG_CONNECTION_MODE` | `direct` (the connector accepts the selected Supabase URI) |
| `DATABASE_URL` | Supabase **transaction pooler** URI, port `6543` |
| `PGPOOL_MAX` | `1` |
| `PGSSL` | `verify` |
| `ADMIN_SCRAPE_TOKEN` | Random secret of at least 32 bytes; never `NEXT_PUBLIC_*` |
| `WORKER_DATABASE_URL` | Supabase **session pooler** URI, port `5432`; used only by protected manual scraper action |
| `EMAIL_USER` | Optional existing mail sender address |
| `EMAIL_PASS` | Optional mail app password; Vercel secret only |
| `EMAIL_TO` | Optional notification recipient |

The Vercel connection is pooled because serverless instances are short-lived.
The SQL route code does not require a Supabase service-role key. Product reads
and writes stay server-side. Add the production domain in Vercel's Domains
settings and set its DNS records exactly as Vercel instructs. Do not put a
database URI in a `NEXT_PUBLIC_` variable.

`POST /api/admin/scrape` is an optional protected one-shot admin action. Call
it with `Authorization: Bearer $ADMIN_SCRAPE_TOKEN`. It runs the full refresh
using its own session-pooler URL (the refresh uses a session advisory lock) and
may need the Vercel function duration available on the selected plan;
Railway is the preferred scheduled runner. Rotate this token if it is exposed.

## 3. Railway scraper Cron service

Create a Railway service from the same GitHub repository and use its root
`Dockerfile`. Add a separate Railway environment, then set:

| Variable | Value |
| --- | --- |
| `PG_CONNECTION_MODE` | `direct` |
| `DATABASE_URL` | Supabase **direct** URI (5432), or **session pooler** URI (5432) if needed |
| `PGPOOL_MAX` | `2` |
| `PGSSL` | `verify` |

In Railway service **Settings**, set the Start Command to `npm run scrape:once`
and the **Cron Schedule** to:

```text
15 2 * * *
```

Railway cron uses UTC, so this is 07:45 India Standard Time. A cron service
starts the command, waits for it to exit, and skips a new scheduled execution
while the previous one is active. The PostgreSQL session advisory lock also
protects against a second worker process. The command iterates every configured
store, records each store's status and timestamps, and isolates store failures.
Use a service resource limit of at least 1 vCPU and 2 GB RAM for Chromium; adjust
after observing actual runtime and memory. Do not set the persistent
`npm run worker:start` command for this Cron service.

For a manual one-shot run, use Railway's service shell/CLI with the same
production worker variables and run `npm run scrape:once`. The protected Vercel
admin route is available when direct HTTP triggering is needed.

## 4. Verify safely

Before opening public traffic:

1. In both environments, run a read-only `SELECT 1` using the configured
   connection path. The application does this on first DB use; Railway's
   one-shot run also verifies connectivity.
2. Confirm the migration tables exist and check a few existing row counts.
3. Deploy Vercel preview; test `/compare`, category/search filters, a product
   detail URL, and the Logs page.
4. Run `npm run scrape:once` from Railway once, then check `scrape_runs`,
   `scrape_logs`, `offers`, and `price_history` in Supabase. A store failure
   should not stop later stores.
5. Confirm the Railway Cron history shows the next UTC run and configure the
   production domain only after preview and worker checks pass.

## Costs and accounts

No provider project, domain, or paid resource is created by this repository
change. Supabase has a free tier, but free projects can pause after inactivity
and have smaller limits; its current Pro plan starts at US$25/month. Railway
currently lists Hobby at US$5/month minimum usage and Pro at US$20/month, with
resource usage billed against the plan. Vercel lists Hobby for personal use
and Pro at US$20/month; production/commercial use and function duration may
require a paid plan. Domain registration and overages are separate. Check the
providers' current plans and workload limits before enabling paid tiers:
[Supabase pricing](https://supabase.com/pricing),
[Railway pricing](https://railway.com/pricing),
[Vercel pricing](https://vercel.com/pricing).
