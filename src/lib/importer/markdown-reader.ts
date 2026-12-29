import crypto from "node:crypto";
import { parseBerlinDateTime } from "@/lib/finance/timezone";

export interface ExtractedNotificationEntry {
  entryKey: string;
  contentHash: string;
  occurrenceRank: number;
  sourceApp: string;
  receivedAt: Date;
  title: string;
  rawText: string;
  lineNumber: number;
  format: "obsidian_bullet" | "semicolon" | "unstructured";
  parseWarning?: string;
}

export interface MarkdownReadResult {
  entries: ExtractedNotificationEntry[];
  fileHash: string;
  totalLines: number;
}

// Observed Obsidian Shortcut format:
// - **19.12.2026, 22:03** (N26): Titel | Text
// - **20.12.2026, 08:21N26** (): Deine Zahlung über 22,00 € bei APPLE.COM/BILL war erfolgreich.
// - **19.12.2026, 22:03** ():
const BULLET_ENTRY_RE =
  /^[-*]\s+\*\*([^*]+)\*\*\s*\(([^)]*)\)\s*:\s*(.*)$/;

// Splits a glued timestamp+app like "20.12.2026, 08:21N26" or "[20.12.2026, 08:21]N26".
// Trailing app name must start with a letter so ", 15:29" is never misparsed as an app name.
const GLUED_DATE_APP_RE =
  /^(?:\[([^\]]+)\]|(\d{1,2}\.\d{1,2}\.\d{4}(?:[,\s]+\d{1,2}:\d{2}(?::\d{2})?)?|\d{4}-\d{2}-\d{2}(?:[T\s]\d{1,2}:\d{2}(?::\d{2})?)?))\s*([A-Za-zÄÖÜäöüß].*)$/;

// When () is empty, some iOS Shortcut setups prepend the app name to the message body:
// e.g. "- **28.12.2026, 12:48** (): Trade Republic 127,32 € bei IKEA ausgegeben."
const LEADING_APP_RE = /^(Trade Republic|comdirect|PayPal|N26)\s+(.*)$/i;

// Alternative bullet without bold: - 19.12.2026, 22:03 (N26): Text
const PLAIN_BULLET_RE =
  /^[-*]\s+(\d{1,2}\.\d{1,2}\.\d{4}(?:[,\s]+\d{1,2}:\d{2}(?::\d{2})?)?|\d{4}-\d{2}-\d{2}(?:[T\s]\d{1,2}:\d{2}(?::\d{2})?)?)\s*\(([^)]*)\)\s*:\s*(.*)$/;

// Semicolon format: Datum;App;Titel;Text (at least 3 fields)
const SEMICOLON_START_RE =
  /^(\d{1,2}\.\d{1,2}\.\d{4}(?:[,\s]+\d{1,2}:\d{2}(?::\d{2})?)?|\d{4}-\d{2}-\d{2}(?:[T\s]\d{1,2}:\d{2}(?::\d{2})?)?);(.*)$/;

function sha256(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

function splitTitleAndBody(combined: string): { title: string; body: string } {
  const trimmed = combined.trim();
  if (!trimmed) return { title: "", body: "" };

  // Handle "[Titel] | [Text]" when either side was empty in the iOS Shortcut
  if (trimmed.startsWith("|")) {
    return { title: "", body: trimmed.slice(1).trim() };
  }
  if (trimmed.endsWith("|")) {
    return { title: trimmed.slice(0, -1).trim(), body: "" };
  }

  // Support "Titel — Text", "Titel – Text", "Titel | Text", or first line = title if multiline
  const lines = trimmed.split("\n");
  if (lines.length > 1) {
    return {
      title: lines[0].trim(),
      body: lines.slice(1).join("\n").trim(),
    };
  }

  for (const sep of [" | ", " — ", " – ", " - "]) {
    const idx = trimmed.indexOf(sep);
    if (idx > 0 && idx < 80) {
      return {
        title: trimmed.slice(0, idx).trim(),
        body: trimmed.slice(idx + sep.length).trim(),
      };
    }
  }

  return { title: "", body: trimmed };
}

function isIgnorableMarkdownLine(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed) return true;
  if (trimmed.startsWith("#")) return true; // Markdown heading
  if (trimmed === "---" || trimmed === "***") return true; // HR / frontmatter delimiter
  if (trimmed.startsWith("<!--") && trimmed.endsWith("-->")) return true;
  return false;
}

/**
 * Reads Bankbenachrichtigungen.md (Obsidian bullet format, semicolon format,
 * multiline continuations, and incomplete lines) with deterministic idempotency keys.
 */
export function parseNotificationsMarkdown(
  content: string,
  fallbackNow = new Date()
): MarkdownReadResult {
  // Strip UTF-8 BOM and normalize line endings
  const normalized = content.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const fileHash = sha256(normalized);
  const lines = normalized.split("\n");

  // Skip YAML frontmatter if present at top of file
  let startIdx = 0;
  if (lines[0]?.trim() === "---") {
    for (let i = 1; i < lines.length; i++) {
      if (lines[i].trim() === "---") {
        startIdx = i + 1;
        break;
      }
    }
  }

  interface RawBlock {
    lineNumber: number;
    format: "obsidian_bullet" | "semicolon" | "unstructured";
    dateRaw: string;
    sourceApp: string;
    title: string;
    bodyLines: string[];
    rawLines: string[];
    parseWarning?: string;
  }

  const blocks: RawBlock[] = [];

  for (let i = startIdx; i < lines.length; i++) {
    const line = lines[i];
    const lineNumber = i + 1;

    const bulletMatch = BULLET_ENTRY_RE.exec(line) ?? PLAIN_BULLET_RE.exec(line);
    if (bulletMatch) {
      let dateRaw = bulletMatch[1].trim();
      let sourceApp = bulletMatch[2].trim();
      let rest = bulletMatch[3];
      if (!sourceApp && !parseBerlinDateTime(dateRaw)) {
        const glued = GLUED_DATE_APP_RE.exec(dateRaw);
        if (glued) {
          dateRaw = (glued[1] ?? glued[2]).trim();
          sourceApp = glued[3].trim();
        }
      }
      if (!sourceApp && rest) {
        const leadingApp = LEADING_APP_RE.exec(rest.trim());
        if (leadingApp) {
          sourceApp = leadingApp[1].trim();
          rest = leadingApp[2].trim();
        }
      }
      blocks.push({
        lineNumber,
        format: "obsidian_bullet",
        dateRaw,
        sourceApp,
        title: "",
        bodyLines: rest ? [rest] : [],
        rawLines: [line],
      });
      continue;
    }

    const semiMatch = SEMICOLON_START_RE.exec(line);
    if (semiMatch) {
      const parts = line.split(";");
      const dateRaw = (parts[0] ?? "").trim();
      const sourceApp = (parts[1] ?? "").trim();
      const title = (parts[2] ?? "").trim();
      const rest = parts.slice(3).join(";").trim();
      blocks.push({
        lineNumber,
        format: "semicolon",
        dateRaw,
        sourceApp,
        title,
        bodyLines: rest ? [rest] : [],
        rawLines: [line],
      });
      continue;
    }

    // Continuation line for an open entry (indented or plain text immediately following an entry)
    if (blocks.length > 0 && line.trim().length > 0 && !line.trim().startsWith("#")) {
      const prev = blocks[blocks.length - 1];
      // Only attach if the previous line wasn't separated by a blank line, or if indented
      const prevRawLineIdx = i - 1;
      const isIndented = /^\s{2,}|\t/.test(line);
      const prevWasNonEmpty = prevRawLineIdx >= startIdx && lines[prevRawLineIdx].trim().length > 0;
      if (isIndented || prevWasNonEmpty) {
        prev.bodyLines.push(line.trim());
        prev.rawLines.push(line);
        continue;
      }
    }

    if (isIgnorableMarkdownLine(line)) {
      continue;
    }

    // Unstructured non-empty line -> preserve so it surfaces in review instead of silently disappearing
    blocks.push({
      lineNumber,
      format: "unstructured",
      dateRaw: "",
      sourceApp: "",
      title: "",
      bodyLines: [line.trim()],
      rawLines: [line],
      parseWarning: "Zeile entspricht nicht dem erwarteten Mitteilungsformat",
    });
  }

  const occurrenceCounts = new Map<string, number>();
  const entries: ExtractedNotificationEntry[] = [];

  for (const b of blocks) {
    let receivedAt = b.dateRaw ? parseBerlinDateTime(b.dateRaw) : null;
    let parseWarning = b.parseWarning;

    if (!receivedAt) {
      receivedAt = fallbackNow;
      parseWarning =
        parseWarning ??
        (b.dateRaw
          ? `Zeitstempel nicht lesbar: "${b.dateRaw}"`
          : "Kein Zeitstempel vorhanden");
    }

    let title = b.title;
    let body = b.bodyLines.join("\n").trim();

    if (b.format === "obsidian_bullet" && !title && body) {
      const split = splitTitleAndBody(body);
      title = split.title;
      body = split.body;
    }

    const rawText = b.rawLines.join("\n").trim();
    const canonicalForHash = [
      b.format,
      b.dateRaw || receivedAt.toISOString().slice(0, 16),
      b.sourceApp.toLowerCase(),
      title,
      body,
      rawText,
    ].join("\u001f");

    const contentHash = sha256(canonicalForHash);
    const rank = (occurrenceCounts.get(contentHash) ?? 0) + 1;
    occurrenceCounts.set(contentHash, rank);
    const entryKey = sha256(`${contentHash}#${rank}`);

    entries.push({
      entryKey,
      contentHash,
      occurrenceRank: rank,
      sourceApp: b.sourceApp,
      receivedAt,
      title,
      rawText,
      lineNumber: b.lineNumber,
      format: b.format,
      parseWarning,
    });
  }

  return {
    entries,
    fileHash,
    totalLines: lines.length,
  };
}
