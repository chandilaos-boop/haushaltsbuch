# Live-Haushaltsbuch (PWA)

Private, deutschsprachige, responsive Progressive Web App (Mac-Browser, iPhone, iPad) zur automatischen Erfassung von Einnahmen und Ausgaben aus Bank-Push-Mitteilungen (Obsidian-Sync) sowie monatlichem CSV-Kontoauszugsabgleich.

## Funktionen im MVP

- **Monatsübersicht (`Europe/Berlin`)**: Einnahmen, Nettoausgaben (abzgl. Erstattungen), Überschuss, konfigurierbarer Budgetpuffer (ohne Budget kein fiktiver Puffer), Fremdwährungen separat ohne unklare Umrechnung.
- **Automatisierter Import**: Lokaler Mac-Importdienst (`importer/watch-obsidian.ts`) überwacht `Bankbenachrichtigungen.md` alle 60 Sekunden mit persistentem Checkpoint und sendet Änderungen verschlüsselt an `/api/import/notifications`.
- **Anbieter-Parser & Datenqualität**: N26, comdirect, Trade Republic, PayPal. Filtert Werbung/Sicherheitsmeldungen (z. B. photoTAN), verknüpft PayPal + Bankabbuchung, erkennt interne Transfers, Erstattungen und Kartenreservierungen, schützt manuelle Korrekturen bei Re-Importen.
- **Prüfliste**: Unklare oder unvollständige Mitteilungen werden nie geraten, sondern mit Original-Rohtext zur manuellen Prüfung vorgelegt.
- **Kontoauszugsabgleich, Excel-Import & Export**: Idempotenter Excel-Import (`.xlsx`, Mehrblatt-Erkennung + herunterladbare Vorlage) zum Nachtragen von Jahresdaten, CSV-Import für Bank-Kontoauszüge, CSV-Export und vollständiges JSON-Backup sowie Löschfunktion.
- **Sicherheit**: Einzelbenutzer-Anmeldung (`scrypt` + signiertes `HttpOnly`-Cookie), eingeschränkter `IMPORT_API_TOKEN`, keine Geheimnisse im Browser/Repo, keine Finanzdaten im PWA-Service-Worker-Cache.

---

## 1. Lokale Einrichtung

### Voraussetzungen
- Node.js ≥ 20 und `pnpm`
- Optional für Produktion: PostgreSQL 15+ (lokal funktioniert die App ohne Docker direkt über eingebettetes PostgreSQL via PGlite).

### Schritt-für-Schritt
```bash
pnpm install
cp .env.example .env.local
```

In `.env.local` mindestens diese Werte setzen:
```bash
# Zufälliges Session-Secret (32 Bytes Hex):
# openssl rand -hex 32
SESSION_SECRET=<dein-zufaelliges-session-secret>

# Zufälliger Token für den Mac-Importer:
# openssl rand -hex 32
IMPORT_API_TOKEN=<dein-zufaelliger-import-token>

# Passwort-Hash erzeugen:
# node -e "const c=require('crypto');const s=c.randomBytes(16).toString('hex');console.log('scrypt:'+s+':'+c.scryptSync('DEIN_PASSWORT',s,64).toString('hex'))"
APP_PASSWORD_HASH=scrypt:<salt>:<hash>
```

Datenbank migrieren und App starten:
```bash
pnpm db:migrate
pnpm dev
```

App im Browser öffnen: `http://localhost:3000` (weiterleitung auf `/login`).

---

## 2. Lokaler Mac-Importdienst (Obsidian -> API)

Prüfe in `.env.local`, dass `OBSIDIAN_NOTIFICATIONS_PATH` auf deine synchronisierte Datei zeigt:
```bash
OBSIDIAN_NOTIFICATIONS_PATH=/Users/<dein-user>/Library/Mobile Documents/iCloud~md~obsidian/Documents/Zweites Gehirn/35 💰 Finanzen/Haushaltsbuch/Bankbenachrichtigungen.md
```

Einmaliger Testlauf:
```bash
pnpm importer:once
```

Dauerbetrieb im Terminal:
```bash
pnpm importer:watch
```

### Hintergrunddienst per macOS `launchd`
1. `importer/com.haushaltsbuch.importer.plist.example` nach `~/Library/LaunchAgents/com.haushaltsbuch.importer.plist` kopieren und Pfade anpassen.
2. Laden:
   ```bash
   launchctl load ~/Library/LaunchAgents/com.haushaltsbuch.importer.plist
   ```
3. Logs prüfen: `/tmp/haushaltsbuch-importer.out.log` und `/tmp/haushaltsbuch-importer.err.log`.

> **Hinweis:** Außerhalb von `localhost` blockiert der Importdienst unverschlüsselte `http://`-Ziele und erzwingt `https://`.

---

## 3. Tests & Qualitätssicherung

```bash
pnpm test        # Unit- & Integrationstests (inkl. echtem PostgreSQL via PGlite)
pnpm typecheck   # TypeScript Strict Check
pnpm build       # Next.js Produktions-Build
```

---

## 4. Deployment & Wartung

1. **PostgreSQL bereitstellen** (empfohlen: EU-Standort, z. B. Deutschland, mit automatischen verschlüsselten Backups).
2. `DATABASE_URL=postgresql://user:pass@host:5432/haushaltsbuch?sslmode=require` setzen.
3. `NODE_ENV=production`, `APP_PASSWORD_HASH`, `SESSION_SECRET` und `IMPORT_API_TOKEN` als sichere Umgebungsvariablen hinterlegen (nie ins Repository committen).
4. Migration ausführen (`pnpm db:migrate`), bauen (`pnpm build`) und starten (`pnpm start`) hinter einem HTTPS-Reverse-Proxy (z. B. Caddy/Nginx).
5. Auf iPhone/iPad in Safari öffnen → **Teilen** → **Zum Home-Bildschirm**.
6. **Wartung:** Monatlich JSON-Backup über **Einstellungen → Voll-Backup (JSON)** sichern und Bank-CSV zum Abgleich importieren.

Weitere Details und offene Entscheidungen: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
