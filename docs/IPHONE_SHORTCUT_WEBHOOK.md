# iPhone-Kurzbefehl: Direkt-Sync über „Inhalte von URL abrufen“

Mit dieser zusätzlichen Aktion sendet dein iPhone jede Bank-Push-Mitteilung **innerhalb von 2 Sekunden** direkt verschlüsselt per HTTPS an deine Live-App auf Vercel – auch wenn dein Mac ausgeschaltet oder zugeklappt ist.

Dein bestehendes Obsidian-Log (`Bankbenachrichtigungen.md`) bleibt einfach bestehen. Dank identischem Idempotenz-Schlüssel (`entry_key`) entstehen **keine Duplikate**, selbst wenn sowohl iPhone als auch Mac dieselbe Meldung senden.

---

## So richtest du es in deinem bestehenden Kurzbefehl ein

Füge **unterhalb** deiner bestehenden Aktion *„Anfügen an Bankbenachrichtigungen.md“* eine neue Aktion hinzu:

1. **Aktion suchen:** `Inhalte von URL abrufen` (*Get Contents of URL*)
2. **URL:**
   ```text
   https://haushaltsbuch-inky.vercel.app/api/import/notifications
   ```
3. Auf den kleinen blauen Pfeil `>` tippen und einstellen:
   - **Methode:** `POST`
   - **Header** (2 Einträge hinzufügen):
     - `Authorization` → `Bearer <DEIN_IMPORT_API_TOKEN>` *(derselbe Token wie in `.env.local` / Vercel)*
     - `Content-Type` → `application/json`
   - **Anfragetext:** `JSON`
   - **Neues Feld hinzufügen (Typ: Text):**
     - **Schlüssel:** `content`
     - **Text:** `- **[Aktuelles Datum]** ([App]): [Titel] | [Text]` *(exakt dieselbe Zeile wie bei deiner Obsidian-Anfügen-Aktion – wichtig: `[Titel]` mitnehmen, weil z. B. PayPal Betrag oder Händler oft im Titel statt im Text sendet!)*

Fertig!

---

## Wie das technisch abläuft
1. Bank-App (N26, Trade Republic, comdirect, PayPal) zeigt eine Push-Mitteilung auf dem iPhone.
2. iOS startet deinen Kurzbefehl im Hintergrund:
   - Schritt 1 schreibt die Zeile lokal in Obsidian (`Bankbenachrichtigungen.md`) als dauerhaftes Text-Backup.
   - Schritt 2 („Inhalte von URL abrufen“) macht einen verschlüsselten `HTTPS POST`-Aufruf an deine Vercel-API, authentifiziert über deinen eingeschränkten `IMPORT_API_TOKEN` (der **nur** Rohmeldungen einliefern darf, aber nichts lesen oder löschen kann).
3. Deine API parst die Zeile, wendet deine **Händler-Regeln-Datenbank** (Kategorie + Fixkosten-Intervall) an und speichert sie in Neon PostgreSQL (Frankfurt).
4. Wenn dein Mac später aufwacht und der `launchd`-Importer dieselbe Zeile aus Obsidian noch einmal schickt, erkennt die Datenbank den identischen `entry_key` und überspringt sie mit **0 Duplikaten**.
5. Ohne das Feld `sourceType` gilt ein Aufruf als `iphone_webhook` (einzelne Meldung) und lässt andere offene Prüffälle unberührt. Nur `markdown_watcher` (vollständige Datei vom Mac) markiert Prüffälle als „Veraltet“, deren Zeile in der Datei korrigiert oder entfernt wurde. `markdown_watcher` daher nie im Kurzbefehl setzen.
