import fs from "node:fs";
import path from "node:path";
import { Pool } from "pg";
import { PGlite } from "@electric-sql/pglite";
import {
  drizzle as drizzlePg,
  type NodePgDatabase,
} from "drizzle-orm/node-postgres";
import {
  drizzle as drizzlePglite,
  type PgliteDatabase,
} from "drizzle-orm/pglite";
import * as schema from "./schema";
import { DEFAULT_ACCOUNTS, DEFAULT_CATEGORIES, seedDefaults } from "./seed";
import { INITIAL_MIGRATION_SQL } from "./migration-sql";

export type AppDatabase =
  | NodePgDatabase<typeof schema>
  | PgliteDatabase<typeof schema>;

interface DbHolder {
  db: AppDatabase;
  initialized: boolean;
  initPromise: Promise<void> | null;
  close: () => Promise<void>;
}

const globalForDb = globalThis as unknown as {
  __haushaltsbuchDb?: DbHolder;
};

const MIGRATION_ADVISORY_LOCK_KEY = 739182741;

async function ensurePostgresSchemaAndSeeds(pool: Pool, db: AppDatabase): Promise<void> {
  // Fast read-only check first so normal serverless cold starts never acquire DDL locks
  // or trigger concurrent CREATE/ALTER TABLE races across parallel Vercel Lambdas.
  const check = await pool.query<{
    has_accounts: boolean;
    has_merchant_rules: boolean;
    has_recurring: boolean;
    has_receipts: boolean;
    has_active_until: boolean;
    has_price_changes: boolean;
    has_net_worth_snapshots: boolean;
    has_net_worth_cash_cols: boolean;
    has_net_worth_metric_cols: boolean;
  }>(`
    SELECT
      to_regclass('public.accounts') IS NOT NULL AS has_accounts,
      to_regclass('public.merchant_rules') IS NOT NULL AS has_merchant_rules,
      to_regclass('public.transaction_receipts') IS NOT NULL AS has_receipts,
      to_regclass('public.net_worth_snapshots') IS NOT NULL AS has_net_worth_snapshots,
      EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'net_worth_snapshots'
          AND column_name = 'cash_n26_cents'
      ) AS has_net_worth_cash_cols,
      EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'net_worth_snapshots'
          AND column_name = 'avg_monthly_expenses_cents'
      ) AS has_net_worth_metric_cols,
      EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'transactions'
          AND column_name = 'is_recurring'
      ) AS has_recurring,
      EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'merchant_rules'
          AND column_name = 'active_until_month'
      ) AS has_active_until,
      EXISTS (
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'public'
          AND table_name = 'merchant_rules'
          AND column_name = 'price_changes'
      ) AS has_price_changes
  `);

  const row = check.rows[0];
  const schemaReady = Boolean(
    row?.has_accounts &&
      row?.has_merchant_rules &&
      row?.has_recurring &&
      row?.has_receipts &&
      row?.has_active_until &&
      row?.has_price_changes &&
      row?.has_net_worth_snapshots &&
      row?.has_net_worth_cash_cols &&
      row?.has_net_worth_metric_cols
  );

  if (!schemaReady) {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT pg_advisory_xact_lock($1)", [
        MIGRATION_ADVISORY_LOCK_KEY,
      ]);
      await client.query(INITIAL_MIGRATION_SQL);
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
    await seedDefaults(db);
    return;
  }

  // Sync default accounts, categories & initial net-worth history if missing
  const [existingAccounts, existingCategories, netWorthCount] =
    await Promise.all([
      pool.query<{ id: string }>(`SELECT id FROM accounts`),
      pool.query<{ id: string; name: string; kind: string }>(
        `SELECT id, name, kind FROM categories`
      ),
      pool.query<{ cnt: number }>(
        `SELECT COUNT(*)::int AS cnt FROM net_worth_snapshots`
      ),
    ]);
  const accIds = new Set(existingAccounts.rows.map((r) => r.id));
  const catById = new Map(existingCategories.rows.map((r) => [r.id, r]));

  const needsSeed =
    DEFAULT_ACCOUNTS.some((a) => !accIds.has(a.id)) ||
    DEFAULT_CATEGORIES.some((c) => {
      const found = catById.get(c.id);
      return !found || found.name !== c.name || found.kind !== c.kind;
    }) ||
    (netWorthCount.rows[0]?.cnt ?? 0) === 0;

  if (needsSeed) {
    await seedDefaults(db);
  }
}

export async function createDatabase(databaseUrl?: string): Promise<{
  db: AppDatabase;
  close: () => Promise<void>;
}> {
  const url =
    databaseUrl ??
    process.env.DATABASE_URL ??
    "pglite://./data/haushaltsbuch.pgdata";

  if (url.startsWith("postgres://") || url.startsWith("postgresql://")) {
    const needsSsl =
      url.includes("sslmode=require") ||
      url.includes("neon.tech") ||
      url.includes("supabase.co");
    const pool = new Pool({
      connectionString: url,
      max: 5,
      idleTimeoutMillis: 20_000,
      connectionTimeoutMillis: 10_000,
      ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    });
    try {
      const db = drizzlePg(pool, { schema });
      await ensurePostgresSchemaAndSeeds(pool, db);
      return {
        db,
        close: async () => {
          await pool.end();
        },
      };
    } catch (err) {
      await pool.end().catch(() => {});
      throw err;
    }
  }

  // Embedded real PostgreSQL via PGlite for local dev & in-memory tests
  let dataDir: string | undefined;
  if (url === "pglite://memory" || url === ":memory:") {
    dataDir = undefined;
  } else {
    const rawPath = url.replace(/^pglite:\/\//, "");
    dataDir = path.resolve(process.cwd(), rawPath);
    fs.mkdirSync(path.dirname(dataDir), { recursive: true });
  }

  const client = dataDir ? new PGlite(dataDir) : new PGlite();
  await client.waitReady;
  await client.exec(INITIAL_MIGRATION_SQL);
  const db = drizzlePglite(client, { schema });
  await seedDefaults(db);

  return {
    db,
    close: async () => {
      await client.close();
    },
  };
}

export async function getDb(): Promise<AppDatabase> {
  if (!globalForDb.__haushaltsbuchDb) {
    const holder: DbHolder = {
      db: undefined as unknown as AppDatabase,
      initialized: false,
      initPromise: null,
      close: async () => {},
    };
    globalForDb.__haushaltsbuchDb = holder;
  }

  const holder = globalForDb.__haushaltsbuchDb;
  if (holder.initialized) {
    return holder.db;
  }

  if (!holder.initPromise) {
    holder.initPromise = createDatabase()
      .then(({ db, close }) => {
        holder.db = db;
        holder.close = close;
        holder.initialized = true;
      })
      .catch((err) => {
        // Never cache a failed initialization promise across requests
        holder.initPromise = null;
        throw err;
      });
  }

  await holder.initPromise;
  return holder.db;
}
