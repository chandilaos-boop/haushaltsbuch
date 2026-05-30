# Haushaltsbuch PWA – Netlify Deployment

Diese ZIP-Datei enthält alles, was du brauchst, um die Haushaltsbuch-App als **Progressive Web App (PWA)** auf Netlify zu veröffentlichen.

---

## **Was ist eine PWA?**

Eine Progressive Web App ist eine Web-App, die sich wie eine native App anfühlt:
- ✅ **Installierbar** – Auf dem Home-Screen wie eine echte App
- ✅ **Offline-Funktionalität** – Funktioniert auch ohne Internet
- ✅ **Push-Benachrichtigungen** – Optional später hinzufügbar
- ✅ **Schnell** – Lädt blitzschnell dank Service Worker Caching

---

## **Schnellstart (5 Minuten)**

### 1. ZIP-Datei entpacken
```bash
unzip haushaltsbuch-pwa.zip
cd haushaltsbuch-pwa
```

### 2. Auf GitHub hochladen
```bash
git init
git add .
git commit -m "Haushaltsbuch PWA"
git branch -M main
git remote add origin https://github.com/dein-username/haushaltsbuch-pwa.git
git push -u origin main
```

### 3. Auf Netlify deployen
1. Gehe zu https://app.netlify.com
2. Klicke **"New site from Git"**
3. Wähle dein GitHub-Repository
4. Netlify erkennt automatisch die `netlify.toml` Konfiguration
5. Klicke **"Deploy"** ✅

**Fertig!** Deine PWA ist live.

---

## **PWA installieren (auf deinem Gerät)**

### iOS (iPhone/iPad)
1. Öffne die App-URL in Safari
2. Tippe das **Share-Icon** (oben)
3. Wähle **"Zum Home-Bildschirm"**
4. App wird wie eine echte App installiert

### Android
1. Öffne die App-URL in Chrome
2. Tippe das **Menü** (drei Punkte oben rechts)
3. Wähle **"App installieren"** oder **"Zum Home-Bildschirm hinzufügen"**
4. App wird wie eine echte App installiert

---

## **Dateistruktur**

```
haushaltsbuch-pwa/
├── app/                    # React Native Screens
├── components/             # Wiederverwendbare Komponenten
├── lib/                    # Geschäftslogik & Hilfsfunktionen
├── hooks/                  # Custom React Hooks
├── public/                 # PWA-Dateien
│   ├── manifest.json      # App-Metadaten
│   ├── service-worker.js  # Offline-Support
│   └── index.html         # HTML-Entry-Point
├── app.config.ts          # Expo-Konfiguration
├── package.json           # Dependencies
├── netlify.toml           # Netlify-Konfiguration
└── PWA_SETUP.md          # Diese Datei
```

---

## **Wichtige Dateien erklärt**

### `public/manifest.json`
Definiert die App-Metadaten:
- App-Name, Beschreibung, Icons
- Start-URL, Display-Modus (standalone)
- Theme-Farbe, Shortcuts

### `public/service-worker.js`
Ermöglicht Offline-Funktionalität:
- Cached App-Dateien beim ersten Besuch
- Funktioniert offline mit gecachten Daten
- Synchronisiert mit Server, wenn online

### `netlify.toml`
Konfiguriert Netlify:
- Build-Befehl: `pnpm install && pnpm run dev:metro`
- Publish-Verzeichnis: `.expo/web`
- Redirects für SPA-Routing
- Cache & Security Headers

---

## **Anpassungen (optional)**

### App-Name ändern
Bearbeite `public/manifest.json`:
```json
{
  "name": "Dein App-Name",
  "short_name": "Kurzer Name"
}
```

### App-Farbe ändern
Bearbeite `public/manifest.json`:
```json
{
  "theme_color": "#2E7D32",
  "background_color": "#ffffff"
}
```

### Icons hinzufügen
Platziere deine Icons im `public/` Verzeichnis:
- `icon-192.png` (192×192px)
- `icon-512.png` (512×512px)
- `icon-maskable-192.png` (für adaptive Icons)
- `icon-maskable-512.png`

---

## **Fehlerbehebung**

### "App lässt sich nicht installieren"
- Stelle sicher, dass die App über **HTTPS** läuft (Netlify macht das automatisch)
- Prüfe, dass `manifest.json` gültig ist
- Versuche einen Hard-Refresh (Ctrl+Shift+R)

### "Offline funktioniert nicht"
- Öffne die Browser-DevTools (F12)
- Gehe zu **Application** → **Service Workers**
- Prüfe, dass der Service Worker "activated" ist
- Teste im Offline-Modus (DevTools → Network → Offline)

### "Icons werden nicht angezeigt"
- Stelle sicher, dass die Icon-Dateien im `public/` Verzeichnis sind
- Prüfe die Pfade in `manifest.json`
- Icons müssen PNG-Format sein (mindestens 192×192px)

---

## **Nächste Schritte**

1. ✅ **Deployen** – Folge dem Schnellstart oben
2. 📱 **Testen** – Installiere die App auf deinem Gerät
3. 🔗 **Teilen** – Gib die URL an Familie/Freunde
4. 🎨 **Branding** – Passe Icons und Farben an
5. 🚀 **Weitere Apps** – Du kannst mehr Apps nach dem gleichen Muster bauen!

---

## **Support**

- **Netlify Docs:** https://docs.netlify.com
- **PWA Docs:** https://web.dev/progressive-web-apps/
- **Expo Web:** https://docs.expo.dev/build/web

Viel Erfolg! 🎉
