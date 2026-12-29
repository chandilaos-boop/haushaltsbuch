export const APP_TIMEZONE = "Europe/Berlin";

interface DateParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number;
  minute: number;
  second: number;
}

const berlinFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

export function getBerlinParts(date: Date): DateParts {
  const parts = berlinFormatter.formatToParts(date);
  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== "literal") {
      map[p.type] = Number.parseInt(p.value, 10);
    }
  }
  return {
    year: map.year,
    month: map.month,
    day: map.day,
    hour: map.hour === 24 ? 0 : map.hour,
    minute: map.minute,
    second: map.second,
  };
}

/**
 * Converts wall-clock time in Europe/Berlin to an exact UTC Date,
 * correctly resolving CET (+01:00) and CEST (+02:00) offsets.
 */
export function berlinWallTimeToUtc(
  year: number,
  month: number,
  day: number,
  hour = 0,
  minute = 0,
  second = 0
): Date {
  // Initial guess treating wall time as UTC
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, second);
  const guessParts = getBerlinParts(new Date(utcGuess));
  const guessAsUtc = Date.UTC(
    guessParts.year,
    guessParts.month - 1,
    guessParts.day,
    guessParts.hour,
    guessParts.minute,
    guessParts.second
  );
  const offsetMs = guessAsUtc - utcGuess;
  const adjusted = utcGuess - offsetMs;

  // Second pass handles DST transition boundaries accurately
  const checkParts = getBerlinParts(new Date(adjusted));
  const checkAsUtc = Date.UTC(
    checkParts.year,
    checkParts.month - 1,
    checkParts.day,
    checkParts.hour,
    checkParts.minute,
    checkParts.second
  );
  const offsetMs2 = checkAsUtc - adjusted;
  return new Date(utcGuess - offsetMs2);
}

/**
 * Returns [startUtc, endUtc) for a YYYY-MM month in Europe/Berlin.
 */
export function getBerlinMonthRange(monthKey: string): {
  startUtc: Date;
  endUtc: Date;
  daysInMonth: number;
} {
  const match = /^(\d{4})-(\d{2})$/.exec(monthKey);
  if (!match) {
    throw new Error(`Ungültiger Monat: ${monthKey} (erwartet YYYY-MM)`);
  }
  const year = Number.parseInt(match[1], 10);
  const month = Number.parseInt(match[2], 10);
  if (month < 1 || month > 12) {
    throw new Error(`Ungültiger Monat: ${monthKey}`);
  }

  const nextYear = month === 12 ? year + 1 : year;
  const nextMonth = month === 12 ? 1 : month + 1;

  const startUtc = berlinWallTimeToUtc(year, month, 1, 0, 0, 0);
  const endUtc = berlinWallTimeToUtc(nextYear, nextMonth, 1, 0, 0, 0);
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();

  return { startUtc, endUtc, daysInMonth };
}

export function getBerlinMonthKey(date: Date): string {
  const p = getBerlinParts(date);
  return `${p.year}-${String(p.month).padStart(2, "0")}`;
}

export function getBerlinDayOfMonth(date: Date): number {
  return getBerlinParts(date).day;
}

export function getCurrentBerlinMonthKey(now = new Date()): string {
  return getBerlinMonthKey(now);
}

/**
 * Parses German or ISO date/time strings assuming Europe/Berlin if no timezone is specified.
 */
export function parseBerlinDateTime(raw: string): Date | null {
  const s = raw.trim().replace(/^\[(.*)\]$/, "$1").trim();
  if (!s) return null;

  // ISO with explicit timezone (Z or +HH:MM)
  if (
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})$/.test(s)
  ) {
    const d = new Date(s);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // German DD.MM.YYYY[, ]HH:MM[:SS]
  const deMatch =
    /^(\d{1,2})\.(\d{1,2})\.(\d{4})(?:[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/.exec(
      s
    );
  if (deMatch) {
    const day = Number.parseInt(deMatch[1], 10);
    const month = Number.parseInt(deMatch[2], 10);
    const year = Number.parseInt(deMatch[3], 10);
    const hour = deMatch[4] ? Number.parseInt(deMatch[4], 10) : 12;
    const minute = deMatch[5] ? Number.parseInt(deMatch[5], 10) : 0;
    const second = deMatch[6] ? Number.parseInt(deMatch[6], 10) : 0;
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return berlinWallTimeToUtc(year, month, day, hour, minute, second);
  }

  // ISO without timezone: YYYY-MM-DD[ T]HH:MM[:SS]
  const isoLocalMatch =
    /^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if (isoLocalMatch) {
    const year = Number.parseInt(isoLocalMatch[1], 10);
    const month = Number.parseInt(isoLocalMatch[2], 10);
    const day = Number.parseInt(isoLocalMatch[3], 10);
    const hour = isoLocalMatch[4] ? Number.parseInt(isoLocalMatch[4], 10) : 12;
    const minute = isoLocalMatch[5] ? Number.parseInt(isoLocalMatch[5], 10) : 0;
    const second = isoLocalMatch[6] ? Number.parseInt(isoLocalMatch[6], 10) : 0;
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    return berlinWallTimeToUtc(year, month, day, hour, minute, second);
  }

  return null;
}

export function formatBerlinDateTime(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: APP_TIMEZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function formatBerlinTime(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: APP_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function getBerlinDateKey(date: Date | string): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const p = getBerlinParts(d);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

export function formatBerlinDateGroupLabel(
  dateKey: string,
  now = new Date()
): string {
  const todayKey = getBerlinDateKey(now);
  if (dateKey === todayKey) return "Heute";

  const yesterday = new Date(now.getTime() - 24 * 60 * 60 * 1000);
  if (dateKey === getBerlinDateKey(yesterday)) return "Gestern";

  const [y, m, d] = dateKey.split("-");
  if (!y || !m || !d) return dateKey;
  return `${d}.${m}.${y}`;
}

export function formatBerlinMonthLabel(monthKey: string): string {
  const { startUtc } = getBerlinMonthRange(monthKey);
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: APP_TIMEZONE,
    month: "long",
    year: "numeric",
  }).format(startUtc);
}
