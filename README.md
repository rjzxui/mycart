# MyCart · Indian PC peripherals price comparison

Production deployment steps and provider-specific environment settings are in
[DEPLOYMENT.md](DEPLOYMENT.md).

MyCart keeps its existing Next.js tracker and adds product discovery, comparison,
price history, and a dedicated daily scraping worker for 16 Indian stores.

## Stores

AltF4Gear, ClawGears, CtrlShiftStore, Curiosity Caps, GenesisPC, Headphone Zone,
Keyora, Kyoren, Loadout, NeoMacro, NMPC, RyuGear, StacksKB, The Audio Store,
Waimers, and XTRO. Store domains and storefront strategies are configured in
`scrapers/stores.json`; supported links and the browser extension use the same
generated registry.

## Install and run locally

Requirements: Node.js 22.15+, npm, Docker or Finch for the Amplify Gen 3 local
backend, and the AWS Amplify Gen 3 CLI (`aws amplifygen3`).

```bash
npm install
npm run amplify:local:init
npm run amplify:local
```

The local command starts PostgreSQL and the existing Next.js dev command without
creating paid AWS resources. It applies the SQL files in `migrations/`.

This follows AWS's current [Gen 3 PostgreSQL connection guide](https://docs.aws.amazon.com/amplify/latest/userguide/backend-database-connect.html)
and [migration workflow](https://docs.aws.amazon.com/amplify/latest/userguide/backend-local-database.html).

Open `http://localhost:3000`. The comparison page is `/compare`; detail pages
are `/products/<id>`. Existing tracker routes, history, settings, and logs are
retained. The home page links into product categories and featured comparisons.

For a self-managed PostgreSQL instance instead of Amplify local, set
`PG_CONNECTION_MODE=direct` and `DATABASE_URL` in `.env.local`, then apply the
migration with PostgreSQL 16 or later:

```powershell
psql $env:DATABASE_URL -v ON_ERROR_STOP=1 -f migrations/20261224000000_create_catalog_and_tracker.sql
```

Never put an Amplify database password or AWS credential in browser code or
commit it. The app uses `@aws-amplifygen3/db-js` server-side in a local Amplify
run or deployment. The connector obtains short-lived database credentials from
the backend environment. Direct `DATABASE_URL` mode is for standalone local
PostgreSQL only.

## Migrate existing SQLite tracker data

After the PostgreSQL migration has been applied and the database connection is
available, run:

```bash
node scripts/migrate-sqlite-to-postgres.mjs collection.db
```

The import preserves tracked product URLs, names, images, store labels, price
history, notification email, and refresh interval. It is transactional and
records a one-time marker in `data_migrations`; a second run stops instead of
duplicating history. Existing encrypted Gmail credentials are intentionally not
copied because the original encryption key may not be present in the new runtime.

## Start the scraper worker

In a second terminal while Amplify local is running, pass the local backend URL
to the server-side connector and start the standalone worker. PowerShell:

```bash
$env:AMPLIFY_BACKEND_URL = aws amplifygen3 local status --output text --query data.endpoint
npm run worker:start
```

This is a separate long-running worker process. It catches up once at startup,
then refreshes daily at 02:15 UTC, and takes a PostgreSQL advisory lock so two
worker instances do not scrape at the same time. To run one refresh manually:

```bash
npm run scrape:once
```

The adapters use public Shopify product JSON, WooCommerce Store API, and
Schema.org product data through Crawlee + Playwright. They read `robots.txt`,
use Crawlee's robots and throttling support, and do not solve CAPTCHAs or evade
access controls. A store that disallows the listing endpoint or blocks a normal
request is recorded as failed/partial in `scrape_runs` and `scrape_logs`.

## Data model and tests

Canonical identity prefers a manufacturer GTIN/MPN when the listing publishes
one; otherwise it uses normalized product name/model and variant label.
Each store listing remains a separate offer with its own availability, vendor
URL, and daily price snapshot. The comparison page highlights the lowest
currently available offer. Store-specific failures and run summaries are
visible in the existing Logs page and PostgreSQL tables.

```bash
npm test
```

The repository remains under its original MIT license and copyright notice in
`LICENSE`.
