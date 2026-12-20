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
import { seedDefaults } from "./seed";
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
      ssl: needsSsl ? { rejectUnauthorized: false } : undefined,
    });
    await pool.query(INITIAL_MIGRATION_SQL);
    const db = drizzlePg(pool, { schema });
    await seedDefaults(db);
    return {
      db,
      close: async () => {
        await pool.end();
      },
    };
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
    holder.initPromise = createDatabase().then(({ db, close }) => {
      holder.db = db;
      holder.close = close;
      holder.initialized = true;
    });
  }

  await holder.initPromise;
  return holder.db;
}
