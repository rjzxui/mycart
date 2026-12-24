CREATE TABLE IF NOT EXISTS products (
  id BIGSERIAL PRIMARY KEY,
  canonical_name TEXT NOT NULL,
  brand TEXT,
  model TEXT,
  variant_key TEXT NOT NULL DEFAULT 'default',
  category TEXT NOT NULL DEFAULT 'peripherals',
  image_url TEXT,
  match_key TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (brand, model, variant_key)
);

CREATE TABLE IF NOT EXISTS vendors (
  id BIGSERIAL PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  hostname TEXT NOT NULL UNIQUE,
  adapter TEXT NOT NULL,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS offers (
  id BIGSERIAL PRIMARY KEY,
  product_id BIGINT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  vendor_id BIGINT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
  product_url TEXT NOT NULL,
  vendor_sku TEXT,
  variant_label TEXT NOT NULL DEFAULT 'default',
  price NUMERIC(12,2),
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  availability TEXT NOT NULL DEFAULT 'unknown',
  last_checked_at TIMESTAMPTZ,
  UNIQUE (vendor_id, product_url)
);

CREATE TABLE IF NOT EXISTS price_history (
  id BIGSERIAL PRIMARY KEY,
  offer_id BIGINT NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
  price NUMERIC(12,2),
  availability TEXT NOT NULL,
  observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  observed_on DATE NOT NULL DEFAULT CURRENT_DATE,
  UNIQUE (offer_id, observed_on)
);

CREATE TABLE IF NOT EXISTS scrape_runs (
  id BIGSERIAL PRIMARY KEY,
  vendor_id BIGINT REFERENCES vendors(id) ON DELETE SET NULL,
  status TEXT NOT NULL CHECK (status IN ('running','success','partial','failed')),
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ,
  products_seen INTEGER NOT NULL DEFAULT 0,
  products_updated INTEGER NOT NULL DEFAULT 0,
  error TEXT
);

CREATE TABLE IF NOT EXISTS scrape_logs (
  id BIGSERIAL PRIMARY KEY,
  run_id BIGINT,
  vendor_id BIGINT REFERENCES vendors(id) ON DELETE SET NULL,
  offer_id BIGINT REFERENCES offers(id) ON DELETE SET NULL,
  level TEXT NOT NULL DEFAULT 'error',
  message TEXT,
  details JSONB,
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  product_id BIGINT,
  source TEXT,
  website TEXT,
  product_name TEXT,
  product_image_url TEXT,
  product_url TEXT,
  current_price NUMERIC(12,2),
  error_message TEXT,
  error_details TEXT
);

CREATE INDEX IF NOT EXISTS idx_offers_product ON offers(product_id);
CREATE INDEX IF NOT EXISTS idx_offers_available_price ON offers(availability, price);
CREATE INDEX IF NOT EXISTS idx_price_history_offer_date ON price_history(offer_id, observed_at DESC);
CREATE INDEX IF NOT EXISTS idx_scrape_logs_recent ON scrape_logs(occurred_at DESC);

-- Compatibility tables keep the existing MyCart screens and API usable during the UI transition.
CREATE TABLE IF NOT EXISTS data (
  transid BIGSERIAL PRIMARY KEY,
  website TEXT,
  name TEXT NOT NULL,
  image TEXT,
  link TEXT NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS dataprice (
  id BIGSERIAL PRIMARY KEY,
  dataid BIGINT NOT NULL REFERENCES data(transid) ON DELETE CASCADE,
  date TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  price NUMERIC(12,2) NOT NULL
);
CREATE TABLE IF NOT EXISTS update_runs (
  id BIGSERIAL PRIMARY KEY,
  source TEXT NOT NULL,
  status TEXT NOT NULL,
  total INTEGER NOT NULL DEFAULT 0,
  processed INTEGER NOT NULL DEFAULT 0,
  success INTEGER NOT NULL DEFAULT 0,
  failure INTEGER NOT NULL DEFAULT 0,
  current_item TEXT,
  error TEXT,
  started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS app_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1), notification_email TEXT NOT NULL DEFAULT '',
  gmail_password_encrypted TEXT, cron_interval_hours INTEGER NOT NULL DEFAULT 24,
  cron_enabled BOOLEAN NOT NULL DEFAULT TRUE, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS cron_control (
  id INTEGER PRIMARY KEY CHECK (id = 1), schedule_version INTEGER NOT NULL DEFAULT 1,
  owner_token TEXT, lease_expires_at TIMESTAMPTZ, next_run_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS data_migrations (
  name TEXT PRIMARY KEY,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  imported_rows INTEGER NOT NULL DEFAULT 0
);
INSERT INTO app_settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;
INSERT INTO cron_control (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

-- Keep the data API closed by default. The trusted Next.js and worker processes
-- use the server-side Amplify PostgreSQL connector as amplify_admin.
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scrape_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.scrape_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dataprice ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.update_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.app_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cron_control ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.data_migrations ENABLE ROW LEVEL SECURITY;
