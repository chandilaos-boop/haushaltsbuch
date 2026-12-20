# Deployment-Anleitung: Vercel + PostgreSQL (EU-Frankfurt, 0 € Free Tier)

## Schritt 1: Code auf GitHub pushen
Prüfen, dass `.env.local` und `data/` nicht getrackt sind (sind in `.gitignore`), dann committen & pushen:
```bash
git add .
git commit -m "Live-Haushaltsbuch MVP mit Excel-Import/Export und Vercel-Support"
git push origin main
```

## Schritt 2: PostgreSQL in EU-Frankfurt anlegen (z. B. Neon Free Tier)
1. Auf [neon.tech](https://neon.tech) einloggen → **New Project**.
2. Region zwingend auf **AWS Europe (Frankfurt) – `eu-central-1`** stellen.
3. Den angezeigten **Connection String** kopieren (`postgresql://...sslmode=require`).

*(Alternativ funktioniert genauso Supabase in Region `eu-central-1` Frankfurt.)*

## Schritt 3: Auf Vercel deployen
1. Auf [vercel.com](https://vercel.com) einloggen → **Add New → Project** → GitHub-Repo `chandilaos-boop/haushaltsbuch` auswählen.
2. **Root Directory:** `.` (Standard, NICHT `haushaltsbuch-pwa-8`!).
3. **Framework Preset:** `Next.js` (wird automatisch erkannt).
4. Unter **Environment Variables** genau diese 4 Werte setzen:

| Variable | Wert |
|---|---|
| `DATABASE_URL` | Dein Neon/Supabase PostgreSQL-Connection-String (`postgresql://...`) |
| `APP_PASSWORD_HASH` | Erzeugt am Mac mit: `node -e "const c=require('crypto');const s=c.randomBytes(16).toString('hex');console.log('scrypt:'+s+':'+c.scryptSync('DEIN_PASSWORT',s,64).toString('hex'))"` |
| `SESSION_SECRET` | Erzeugt am Mac mit: `openssl rand -hex 32` |
| `IMPORT_API_TOKEN` | Erzeugt am Mac mit: `openssl rand -hex 32` |

5. Auf **Deploy** klicken. Die Tabellen und Standardkategorien werden beim ersten Aufruf automatisch angelegt.

## Schritt 4: Daten einspielen & PWA installieren
1. Deine neue HTTPS-URL (z. B. `https://haushaltsbuch-xxx.vercel.app`) öffnen und mit deinem Passwort anmelden.
2. Unter **Einstellungen → Excel-Import** deine `Haushaltsbuch 2026.xlsx` hochladen → alle 471 Jahresbuchungen sind sofort drin.
3. **iPhone / iPad:** URL in Safari öffnen → **Teilen** → **Zum Home-Bildschirm**.
4. **Mac:** URL in Safari öffnen → **Ablage → Zum Dock hinzufügen**.

## Schritt 5: Mac-Importer dauerhaft auf die Vercel-URL umstellen
In deiner lokalen `.env.local` diese beiden Zeilen auf deine Live-App anpassen:
```bash
HAUSHALTSBUCH_API_URL=https://DEINE-APP.vercel.app
IMPORT_API_TOKEN=<derselbe-token-wie-auf-vercel>
```
Einmal testen (mit `--force`, damit die bestehende `Bankbenachrichtigungen.md` auch in die Cloud-DB wandert):
```bash
pnpm importer:once --force
```
Danach `launchd` für automatischen Start beim Mac-Login aktivieren:
```bash
cp importer/com.haushaltsbuch.importer.plist.example ~/Library/LaunchAgents/com.haushaltsbuch.importer.plist
# In der kopierten Datei DEIN_BENUTZERNAME durch jan-hendrikpfleging ersetzen, dann laden:
launchctl load ~/Library/LaunchAgents/com.haushaltsbuch.importer.plist
```
