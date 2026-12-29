import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Haushaltsbuch",
  description:
    "Privates Haushaltsbuch mit Monatsübersicht, Budgetpuffer und automatischem Import.",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { url: "/icons/icon-512.svg", sizes: "any", type: "image/svg+xml" },
    ],
    apple: { url: "/icons/apple-touch-icon.png", sizes: "180x180" },
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Haushaltsbuch",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  minimumScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8fafc" },
    { media: "(prefers-color-scheme: dark)", color: "#09090b" },
  ],
};

const themeInitScript = `
(function() {
  try {
    var now = new Date();
    var hour = now.getHours();
    var dateStr = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
    try {
      var parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Europe/Berlin',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        hourCycle: 'h23'
      }).formatToParts(now);
      var map = {};
      parts.forEach(function(p) { if (p.type !== 'literal') map[p.type] = p.value; });
      if (map.year && map.month && map.day) dateStr = map.year + '-' + map.month + '-' + map.day;
      if (map.hour) {
        var h = parseInt(map.hour, 10);
        if (!isNaN(h)) hour = h === 24 ? 0 : h;
      }
    } catch (e) {}
    var isDay = hour >= 7 && hour < 20;
    var periodKey = isDay ? (dateStr + '-day') : (hour < 7 ? (function() {
      var prev = new Date(now.getTime() - 12 * 60 * 60 * 1000);
      return prev.getFullYear() + '-' + String(prev.getMonth() + 1).padStart(2, '0') + '-' + String(prev.getDate()).padStart(2, '0') + '-night';
    })() : (dateStr + '-night'));
    var theme = isDay ? 'light' : 'dark';
    var raw = localStorage.getItem('hb-theme-override');
    if (raw) {
      var parsed = JSON.parse(raw);
      if (parsed && parsed.period === periodKey && (parsed.theme === 'light' || parsed.theme === 'dark')) {
        theme = parsed.theme;
      }
    }
    var isDark = theme === 'dark';
    document.documentElement.classList.toggle('dark', isDark);
    var color = isDark ? '#09090b' : '#f8fafc';
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    metas.forEach(function(m) { m.setAttribute('content', color); });
  } catch (e) {}
  try {
    var preventZoom = function(e) { e.preventDefault(); };
    document.addEventListener('gesturestart', preventZoom, { passive: false });
    document.addEventListener('gesturechange', preventZoom, { passive: false });
  } catch (e) {}
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="de" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-screen antialiased">
        <div className="ios-top-edge-guard" aria-hidden="true" />
        {children}
      </body>
    </html>
  );
}
