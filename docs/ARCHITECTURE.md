# Architektur & Offene Entscheidungen – Live-Haushaltsbuch

## 1. Befund: Vorhandene Projektstruktur & Obsidian-Quelle

### 1.1 Vorhandenes Repository (`haushaltsbuch-pwa-8/`)
- Im Repository lag bereits ein älterer Prototyp unter `haushaltsbuch-pwa-8/` (Expo / React Native Web / Manus-Template).
- Technischer Befund: kein Backend (`server/` fehlt), clientseitiger `AsyncStorage`, `netlify.toml` zeigt auf `pnpm run dev:metro`, keine PostgreSQL-Migrationen, keine serverseitige Authentifizierung.
- **Entscheidung:** `haushaltsbuch-pwa-8/` bleibt unverändert als Legacy-Referenz erhalten. Das neue **Live-Haushaltsbuch** wurde sauber im Repository-Root als **Next.js 15 + TypeScript + PostgreSQL (Drizzle ORM)** Anwendung aufgebaut.

### 1.2 Tatsächliche Markdown-Quelle im Obsidian-Vault
- **Verifizierter absoluter Pfad:**
  `/Users/jan-hendrikpfleging/Library/Mobile Documents/iCloud~md~obsidian/Documents/Zweites Gehirn/35 💰 Finanzen/Haushaltsbuch/Bankbenachrichtigungen.md`
  *(Hinweis: Der Ordner im Vault heißt `35 💰 Finanzen` mit Emoji, nicht `35 Finanzen`.)*
- **Beobachteter Inhalt am 19.12.2026:**
  ```markdown
  - **19.12.2026, 22:03** (): 
  ```
- **Wichtige Erkenntnis:** Die iPhone-Kurzbefehle-Automation schreibt im Markdown-Bullet-Format `- **DD.MM.YYYY, HH:MM** (<App>): <Text>`, allerdings waren App-Name und Text beim ersten Eintrag leer. Die Automation muss mit einer echten Push-Mitteilung geprüft werden, damit App, Titel und Mitteilungstext zuverlässig übergeben werden.
- **Parser-Konsequenz:** Der Reader (`src/lib/importer/markdown-reader.ts`) unterstützt sowohl das beobachtete Markdown-Bullet-Format (inkl. Mehrzeilern) als auch das Semikolon-Format (`Datum;App;Titel;Text`). Leere oder unvollständige Einträge landen sicher in der **Prüfliste** (`needs_review`), statt verloren zu gehen oder geraten zu werden.

## 2. Zielarchitektur

```text
iPhone-Kurzbefehl (Push-Mitteilungen)
        │ (iCloud Drive Sync)
        ▼
Obsidian Vault: .../35 💰 Finanzen/Haushaltsbuch/Bankbenachrichtigungen.md
        │ (pollt alle 60s, SHA-256 Checkpoint)
        ▼
Lokaler Mac-Importdienst (importer/watch-obsidian.ts, launchd)
        │ HTTPS POST + Bearer IMPORT_API_TOKEN (nur Schreibrecht für Rohmeldungen)
        ▼
Next.js API (/api/import/notifications) ──► PostgreSQL (raw_notifications, transactions,
                                            transaction_sources, accounts, categories,
                                            budgets, import_runs)
        ▲
        │ HTTPS + HttpOnly Session-Cookie (Single-User Login)
        ▼
Responsive PWA (Mac-Browser, iPhone, iPad)
```

## 3. Datenqualität, Idempotenz & Finanzlogik

- **Geldwerte:** Ausschließlich als ganzzahlige Cent (`amount_cents: integer`). Kein Floating-Point.
- **Zeitzone:** Monatsgrenzen strikt in `Europe/Berlin` (CET/CEST-sicher).
- **Idempotenz ohne Verlust identischer Zahlungen:** Jeder Eintrag erhält einen deterministischen `entry_key = sha256(content_hash + "#" + occurrence_rank)`. Wiederholte Importe derselben Datei erzeugen 0 Duplikate; zwei legitime identische Zahlungen in derselben Datei erhalten `#1` und `#2` und bleiben beide erhalten.
- **Mehrquellen-Zuordnung (`transaction_sources`):** PayPal-Mitteilung + Bankabbuchung (`PAYPAL *...`) innerhalb von ±5 Tagen werden verknüpft (`linked_paypal_debit`) statt doppelt gezählt. Kartenreservierungen (`pending_card`) werden beim Settlement (`confirmed`) hochgestuft.
- **Schutz manueller Korrekturen:** Manuell geänderte Felder werden in `manual_override_fields` gespeichert und bei Folge-Importen niemals überschrieben.
- **Kategorien:** Bewusst ohne Emojis (gemäß dokumentierter Präferenz in `00_Haushaltsbuch MOC.md`).
- **PWA-Sicherheit:** Der Service Worker (`public/sw.js`) cached ausschließlich statische App-Shell-Dateien – niemals `/api/*` oder Finanzdaten.

## 4. Datenbank-Betrieb (Produktion & Lokal)

- **Produktion:** Echtes PostgreSQL über `DATABASE_URL=postgresql://...` (`pg` + `drizzle-orm/node-postgres`), Schema in `drizzle/0000_initial.sql`.
- **Lokale Entwicklung & Tests ohne Docker:** `DATABASE_URL=pglite://./data/haushaltsbuch.pgdata` (bzw. `pglite://memory` in Vitest) nutzt echtes eingebettetes PostgreSQL (`@electric-sql/pglite`) mit identischem Dialekt und identischer SQL-Migration.

## 5. Offene Entscheidungen (Abstimmung erforderlich)

| Thema | Aktueller Stand | Entscheidung nötig |
|---|---|---|
| **Reales Dateiformat & Automation** | Erster Eintrag `- **19.12.2026, 22:03** (): ` hatte leere Felder | Mit echter Testzahlung (N26/PayPal/comdirect/TR) prüfen und anonymisierte Beispiele für Parser-Feinschliff liefern |
| **Direkt-Webhook vs. Mac-Importer** | Mac-Importer funktioniert bei eingeschaltetem Mac (1 Min. Takt) | Soll der iPhone-Kurzbefehl später optional direkt an `/api/import/notifications` senden (funktioniert auch bei ausgeschaltetem Mac)? |
| **Hosting & Datenstandort** | Noch nicht festgelegt (keine kostenpflichtigen Dienste eingerichtet) | EU-Hosting wählen (z. B. Hetzner VPS in Deutschland, Fly.io Frankfurt, oder Self-Hosting) + Managed/Backup-PostgreSQL |
| **Monatsbudget** | Konfigurierbar pro Monat in der App (ohne Budget kein fiktiver Puffer) | Konkreten Monatsbetrag in den Einstellungen eintragen |
| **Fixkosten & Sparquote** | Kategorie `Sparen & Investitionen` standardmäßig nicht budgetrelevant | Festlegen, welche Fixkosten/Sparpläne im Budgetpuffer zählen sollen |
| **Importfrequenz** | Standardmäßig 60 Sekunden (`IMPORT_INTERVAL_SECONDS=60`) | Bei Bedarf anpassen |
