// Synchronized with drizzle/0000_initial.sql so serverless deployments (e.g. Vercel)
// never fail due to missing filesystem files during cold start.
export const INITIAL_MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS "accounts" (
  "id" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "provider" text NOT NULL,
  "iban_last4" text,
  "currency" text DEFAULT 'EUR' NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "categories" (
  "id" text PRIMARY KEY NOT NULL,
  "name" text NOT NULL,
  "kind" text NOT NULL,
  "color" text DEFAULT '#64748b' NOT NULL,
  "is_budget_relevant" boolean DEFAULT true NOT NULL,
  "sort_order" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "import_runs" (
  "id" text PRIMARY KEY NOT NULL,
  "source_type" text NOT NULL,
  "status" text NOT NULL,
  "started_at" timestamp with time zone DEFAULT now() NOT NULL,
  "finished_at" timestamp with time zone,
  "total_entries" integer DEFAULT 0 NOT NULL,
  "new_entries" integer DEFAULT 0 NOT NULL,
  "created_transactions" integer DEFAULT 0 NOT NULL,
  "review_entries" integer DEFAULT 0 NOT NULL,
  "ignored_entries" integer DEFAULT 0 NOT NULL,
  "error_count" integer DEFAULT 0 NOT NULL,
  "error_message" text,
  "checkpoint" jsonb
);

CREATE INDEX IF NOT EXISTS "import_runs_started_at_idx" ON "import_runs" ("started_at");

CREATE TABLE IF NOT EXISTS "raw_notifications" (
  "id" text PRIMARY KEY NOT NULL,
  "entry_key" text NOT NULL,
  "content_hash" text NOT NULL,
  "occurrence_rank" integer DEFAULT 1 NOT NULL,
  "source_app" text DEFAULT '' NOT NULL,
  "received_at" timestamp with time zone NOT NULL,
  "title" text DEFAULT '' NOT NULL,
  "raw_text" text NOT NULL,
  "import_run_id" text REFERENCES "import_runs"("id") ON DELETE SET NULL,
  "parser_status" text DEFAULT 'pending' NOT NULL,
  "parser_reason" text,
  "parsed_payload" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "raw_notifications_entry_key_uidx" ON "raw_notifications" ("entry_key");
CREATE INDEX IF NOT EXISTS "raw_notifications_received_at_idx" ON "raw_notifications" ("received_at");
CREATE INDEX IF NOT EXISTS "raw_notifications_parser_status_idx" ON "raw_notifications" ("parser_status");

CREATE TABLE IF NOT EXISTS "transactions" (
  "id" text PRIMARY KEY NOT NULL,
  "occurred_at" timestamp with time zone NOT NULL,
  "amount_cents" integer NOT NULL,
  "currency" text DEFAULT 'EUR' NOT NULL,
  "type" text NOT NULL,
  "merchant" text NOT NULL,
  "note" text DEFAULT '' NOT NULL,
  "category_id" text REFERENCES "categories"("id") ON DELETE SET NULL,
  "account_id" text REFERENCES "accounts"("id") ON DELETE SET NULL,
  "status" text DEFAULT 'confirmed' NOT NULL,
  "is_manual" boolean DEFAULT false NOT NULL,
  "manual_override_fields" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "is_demo" boolean DEFAULT false NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "transactions_occurred_at_idx" ON "transactions" ("occurred_at");
CREATE INDEX IF NOT EXISTS "transactions_status_idx" ON "transactions" ("status");
CREATE INDEX IF NOT EXISTS "transactions_type_idx" ON "transactions" ("type");

CREATE TABLE IF NOT EXISTS "transaction_sources" (
  "id" text PRIMARY KEY NOT NULL,
  "transaction_id" text NOT NULL REFERENCES "transactions"("id") ON DELETE CASCADE,
  "raw_notification_id" text NOT NULL REFERENCES "raw_notifications"("id") ON DELETE CASCADE,
  "relation" text DEFAULT 'primary' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "transaction_sources_tx_raw_uidx" ON "transaction_sources" ("transaction_id", "raw_notification_id");
CREATE INDEX IF NOT EXISTS "transaction_sources_raw_idx" ON "transaction_sources" ("raw_notification_id");

CREATE TABLE IF NOT EXISTS "budgets" (
  "id" text PRIMARY KEY NOT NULL,
  "month" text NOT NULL,
  "amount_cents" integer NOT NULL,
  "currency" text DEFAULT 'EUR' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "budgets_month_uidx" ON "budgets" ("month");

-- Migration 0001: Wiederkehrende Zahlungen (Fixkosten) & Händler-Regeln-Datenbank
ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "is_recurring" boolean DEFAULT false NOT NULL;
ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "recurrence_interval_value" integer;
ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "recurrence_interval_unit" text;

CREATE TABLE IF NOT EXISTS "merchant_rules" (
  "id" text PRIMARY KEY NOT NULL,
  "match_pattern" text NOT NULL,
  "normalized_merchant" text,
  "category_id" text REFERENCES "categories"("id") ON DELETE SET NULL,
  "account_id" text REFERENCES "accounts"("id") ON DELETE SET NULL,
  "is_recurring" boolean DEFAULT false NOT NULL,
  "recurrence_interval_value" integer,
  "recurrence_interval_unit" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "merchant_rules_pattern_uidx" ON "merchant_rules" ("match_pattern");

-- Migration 0002: Belege / Kassenzettel zu Buchungen
CREATE TABLE IF NOT EXISTS "transaction_receipts" (
  "id" text PRIMARY KEY NOT NULL,
  "transaction_id" text NOT NULL REFERENCES "transactions"("id") ON DELETE CASCADE,
  "file_name" text DEFAULT 'beleg.jpg' NOT NULL,
  "mime_type" text DEFAULT 'image/jpeg' NOT NULL,
  "size_bytes" integer DEFAULT 0 NOT NULL,
  "image_data" text NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "transaction_receipts_tx_idx" ON "transaction_receipts" ("transaction_id");

-- Migration 0003: Laufzeitende (active_until_month) für befristete / gekündigte Fixkosten
ALTER TABLE "merchant_rules" ADD COLUMN IF NOT EXISTS "active_until_month" text;

-- Migration 0004: Geplante Preisänderungen (price_changes) ab einem bestimmten Monat
ALTER TABLE "merchant_rules" ADD COLUMN IF NOT EXISTS "price_changes" jsonb DEFAULT '[]'::jsonb NOT NULL;

-- Migration 0005: Vermögensbilanz (monatliche Stände für Depot, Immobiliensparkonto & Schulden)
CREATE TABLE IF NOT EXISTS "net_worth_snapshots" (
  "id" text PRIMARY KEY NOT NULL,
  "month" text NOT NULL,
  "recorded_at" text NOT NULL,
  "depot_cents" integer DEFAULT 0 NOT NULL,
  "real_estate_savings_cents" integer DEFAULT 0 NOT NULL,
  "cash_other_cents" integer DEFAULT 0 NOT NULL,
  "debt_kfw_cents" integer DEFAULT 0 NOT NULL,
  "debt_studierendenwerk_cents" integer DEFAULT 0 NOT NULL,
  "debt_bafoeg_cents" integer DEFAULT 0 NOT NULL,
  "debt_other_cents" integer DEFAULT 0 NOT NULL,
  "note" text DEFAULT '' NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS "net_worth_snapshots_month_uidx" ON "net_worth_snapshots" ("month");

-- Migration 0006: Einzelkontostände in Vermögensbilanz (N26, comdirect, PayPal, Bargeld, TR Cash)
ALTER TABLE "net_worth_snapshots" ADD COLUMN IF NOT EXISTS "cash_n26_cents" integer DEFAULT 0 NOT NULL;
ALTER TABLE "net_worth_snapshots" ADD COLUMN IF NOT EXISTS "cash_comdirect_cents" integer DEFAULT 0 NOT NULL;
ALTER TABLE "net_worth_snapshots" ADD COLUMN IF NOT EXISTS "cash_paypal_cents" integer DEFAULT 0 NOT NULL;
ALTER TABLE "net_worth_snapshots" ADD COLUMN IF NOT EXISTS "cash_physical_cents" integer DEFAULT 0 NOT NULL;
ALTER TABLE "net_worth_snapshots" ADD COLUMN IF NOT EXISTS "cash_trade_republic_cents" integer DEFAULT 0 NOT NULL;

-- Migration 0007: Kennzahlen in Vermögensbilanz (Einzahlungen, Tilgung, Inflation, Ø Ausgaben)
ALTER TABLE "net_worth_snapshots" ADD COLUMN IF NOT EXISTS "deposits_cents" integer;
ALTER TABLE "net_worth_snapshots" ADD COLUMN IF NOT EXISTS "debt_repayment_cents" integer;
ALTER TABLE "net_worth_snapshots" ADD COLUMN IF NOT EXISTS "inflation_rate_bp" integer;
ALTER TABLE "net_worth_snapshots" ADD COLUMN IF NOT EXISTS "avg_monthly_expenses_cents" integer;
`;
