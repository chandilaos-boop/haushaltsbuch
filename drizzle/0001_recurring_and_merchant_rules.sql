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
