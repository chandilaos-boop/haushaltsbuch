export type ThemeMode = "light" | "dark";

export const THEME_OVERRIDE_KEY = "hb-theme-override";
export const DAY_START_HOUR = 7;
export const NIGHT_START_HOUR = 20;

export function getBerlinThemePeriod(now = new Date()): {
  periodKey: string;
  defaultTheme: ThemeMode;
} {
  let year = String(now.getFullYear());
  let month = String(now.getMonth() + 1).padStart(2, "0");
  let day = String(now.getDate()).padStart(2, "0");
  let hour = now.getHours();

  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Europe/Berlin",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23",
    }).formatToParts(now);

    const map: Record<string, string> = {};
    for (const p of parts) {
      if (p.type !== "literal") map[p.type] = p.value;
    }
    if (map.year) year = map.year;
    if (map.month) month = map.month;
    if (map.day) day = map.day;
    if (map.hour) {
      const parsed = Number.parseInt(map.hour, 10);
      if (!Number.isNaN(parsed)) hour = parsed === 24 ? 0 : parsed;
    }
  } catch {
    // Fallback to local clock
  }

  const isDay = hour >= DAY_START_HOUR && hour < NIGHT_START_HOUR;
  const dateStr = `${year}-${month}-${day}`;

  if (isDay) {
    return { periodKey: `${dateStr}-day`, defaultTheme: "light" };
  }

  // Hours 00:00..06:59 belong to the night that started the previous evening
  if (hour < DAY_START_HOUR) {
    const prev = new Date(now.getTime() - 12 * 60 * 60 * 1000);
    const prevDate = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, "0")}-${String(prev.getDate()).padStart(2, "0")}`;
    return { periodKey: `${prevDate}-night`, defaultTheme: "dark" };
  }

  return { periodKey: `${dateStr}-night`, defaultTheme: "dark" };
}

export function resolveCurrentTheme(now = new Date()): ThemeMode {
  const { periodKey, defaultTheme } = getBerlinThemePeriod(now);
  try {
    const raw = localStorage.getItem(THEME_OVERRIDE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { theme?: ThemeMode; period?: string };
      if (
        parsed.period === periodKey &&
        (parsed.theme === "light" || parsed.theme === "dark")
      ) {
        return parsed.theme;
      }
    }
  } catch {
    // ignore storage errors
  }
  return defaultTheme;
}

export function applyThemeToDocument(theme: ThemeMode): void {
  const isDark = theme === "dark";
  document.documentElement.classList.toggle("dark", isDark);
  const color = isDark ? "#09090b" : "#f8fafc";
  document
    .querySelectorAll('meta[name="theme-color"]')
    .forEach((m) => m.setAttribute("content", color));
}

export function saveThemeOverrideForCurrentPeriod(
  theme: ThemeMode,
  now = new Date()
): void {
  const { periodKey, defaultTheme } = getBerlinThemePeriod(now);
  try {
    if (theme === defaultTheme) {
      localStorage.removeItem(THEME_OVERRIDE_KEY);
    } else {
      localStorage.setItem(
        THEME_OVERRIDE_KEY,
        JSON.stringify({ theme, period: periodKey })
      );
    }
  } catch {
    // ignore storage errors
  }
}
