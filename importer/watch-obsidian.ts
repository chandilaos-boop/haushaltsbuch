import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

interface LocalCheckpoint {
  filePath: string;
  lastSha256: string | null;
  lastSize: number;
  lastMtimeMs: number;
  lastSyncedAt: string | null;
}

const DEFAULT_OBSIDIAN_PATH =
  "/Users/jan-hendrikpfleging/Library/Mobile Documents/iCloud~md~obsidian/Documents/Zweites Gehirn/35 💰 Finanzen/Haushaltsbuch/Bankbenachrichtigungen.md";

function loadEnvFile(envPath: string): void {
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eqIdx = trimmed.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = trimmed.slice(0, eqIdx).trim();
    const val = trimmed
      .slice(eqIdx + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

function readCheckpoint(checkpointPath: string, filePath: string): LocalCheckpoint {
  try {
    if (fs.existsSync(checkpointPath)) {
      return JSON.parse(fs.readFileSync(checkpointPath, "utf8")) as LocalCheckpoint;
    }
  } catch {
    // Fallback to clean checkpoint
  }
  return {
    filePath,
    lastSha256: null,
    lastSize: 0,
    lastMtimeMs: 0,
    lastSyncedAt: null,
  };
}

function writeCheckpoint(checkpointPath: string, cp: LocalCheckpoint): void {
  fs.mkdirSync(path.dirname(checkpointPath), { recursive: true });
  fs.writeFileSync(checkpointPath, JSON.stringify(cp, null, 2), "utf8");
}

function isLocalhostUrl(urlStr: string): boolean {
  try {
    const u = new URL(urlStr);
    return u.hostname === "localhost" || u.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

async function runSyncOnce(config: {
  filePath: string;
  apiUrl: string;
  token: string;
  checkpointPath: string;
  force: boolean;
}): Promise<void> {
  if (!fs.existsSync(config.filePath)) {
    console.warn(`[Importer] Datei nicht gefunden: ${config.filePath}`);
    return;
  }

  const stat = fs.statSync(config.filePath);
  const content = fs.readFileSync(config.filePath, "utf8");
  const sha256 = crypto.createHash("sha256").update(content, "utf8").digest("hex");

  const checkpoint = readCheckpoint(config.checkpointPath, config.filePath);

  if (!config.force && checkpoint.lastSha256 === sha256) {
    return;
  }

  const truncated = stat.size < checkpoint.lastSize;
  const endpoint = `${config.apiUrl.replace(/\/+$/, "")}/api/import/notifications`;

  if (!endpoint.startsWith("https://") && !isLocalhostUrl(endpoint)) {
    throw new Error(
      `Unsichere Ziel-URL blockiert: ${endpoint}. Außerhalb von localhost ist HTTPS zwingend erforderlich.`
    );
  }

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.token}`,
    },
    body: JSON.stringify({
      content,
      sourceType: "markdown_watcher",
      checkpoint: {
        filePath: path.basename(config.filePath),
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        sha256,
        truncated,
      },
    }),
  });

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new Error(`API-Fehler (${response.status}): ${text.slice(0, 200)}`);
  }

  const result = (await response.json()) as {
    newEntries: number;
    createdTransactions: number;
    linkedTransactions: number;
    reviewEntries: number;
    ignoredEntries: number;
  };

  writeCheckpoint(config.checkpointPath, {
    filePath: config.filePath,
    lastSha256: sha256,
    lastSize: stat.size,
    lastMtimeMs: stat.mtimeMs,
    lastSyncedAt: new Date().toISOString(),
  });

  console.log(
    `[Importer] Synchronisiert (${new Date().toLocaleTimeString("de-DE")}): ` +
      `neu=${result.newEntries}, Buchungen=${result.createdTransactions}, ` +
      `verknüpft=${result.linkedTransactions}, Prüfung=${result.reviewEntries}, ` +
      `ignoriert=${result.ignoredEntries}`
  );
}

async function main(): Promise<void> {
  loadEnvFile(path.resolve(process.cwd(), ".env.local"));
  loadEnvFile(path.resolve(process.cwd(), ".env"));

  const args = new Set(process.argv.slice(2));
  const runOnce = args.has("--once");
  const force = args.has("--force");

  const filePath =
    process.env.OBSIDIAN_NOTIFICATIONS_PATH || DEFAULT_OBSIDIAN_PATH;
  const apiUrl = process.env.HAUSHALTSBUCH_API_URL || "http://localhost:3000";
  const token = process.env.IMPORT_API_TOKEN || "";
  const intervalSeconds = Math.max(
    10,
    Number.parseInt(process.env.IMPORT_INTERVAL_SECONDS || "60", 10) || 60
  );
  const checkpointPath = path.resolve(
    process.cwd(),
    process.env.IMPORT_CHECKPOINT_PATH || "./data/importer-checkpoint.json"
  );

  if (!token || token.length < 16) {
    console.error(
      "[Importer] IMPORT_API_TOKEN fehlt oder ist zu kurz (mind. 16 Zeichen). Bitte in .env.local setzen."
    );
    process.exit(1);
  }

  const config = { filePath, apiUrl, token, checkpointPath, force };

  const safeRun = async () => {
    try {
      await runSyncOnce(config);
    } catch (err) {
      console.error(
        `[Importer] Fehler bei Synchronisation (${new Date().toLocaleTimeString("de-DE")}):`,
        err instanceof Error ? err.message : err
      );
    }
  };

  await safeRun();

  if (runOnce) {
    return;
  }

  console.log(
    `[Importer] Überwache ${filePath} alle ${intervalSeconds}s -> ${apiUrl}`
  );
  setInterval(() => {
    void safeRun();
  }, intervalSeconds * 1000);
}

main().catch((err) => {
  console.error("[Importer] Abbruch:", err);
  process.exit(1);
});
