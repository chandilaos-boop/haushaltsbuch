import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { eq } from "drizzle-orm";
import { createDatabase, type AppDatabase } from "@/db/client";
import {
  merchantRules,
  rawNotifications,
  transactions,
  transactionSources,
} from "@/db/schema";
import { ingestMarkdownContent } from "@/lib/importer/ingest-service";
import { importBankCsv } from "@/lib/importer/csv-importer";
import { createSessionToken, verifySessionToken } from "@/lib/auth";
import {
  formatRecurrenceLabel,
  monthlyEquivalentCents,
} from "@/lib/finance/merchant-rules";

describe("End-to-End Import, Idempotenz, Deduplizierung & CSV (PostgreSQL/PGlite)", () => {
  let db: AppDatabase;
  let close: () => Promise<void>;

  beforeEach(async () => {
    const instance = await createDatabase("pglite://memory");
    db = instance.db;
    close = instance.close;
  });

  afterEach(async () => {
    await close();
  });

  it("erzeugt bei wiederholtem Import keine Duplikate, bewahrt aber zwei identische legitime Zahlungen", async () => {
    const content = [
      "- **19.12.2026, 10:15** (N26): Kartenzahlung – 3,50 € bei Bäcker Müller bezahlt",
      "- **19.12.2026, 10:15** (N26): Kartenzahlung – 3,50 € bei Bäcker Müller bezahlt",
    ].join("\n");

    const run1 = await ingestMarkdownContent(db, { content });
    expect(run1.newEntries).toBe(2);
    expect(run1.createdTransactions).toBe(2);

    // Re-import identical file -> 0 new entries, 0 duplicates
    const run2 = await ingestMarkdownContent(db, { content });
    expect(run2.newEntries).toBe(0);
    expect(run2.createdTransactions).toBe(0);

    // Truncated file (only 1st line left) -> still 0 duplicates, both original transactions remain
    const truncated =
      "- **19.12.2026, 10:15** (N26): Kartenzahlung – 3,50 € bei Bäcker Müller bezahlt";
    const run3 = await ingestMarkdownContent(db, { content: truncated });
    expect(run3.newEntries).toBe(0);

    const allTxs = await db.select().from(transactions);
    expect(allTxs).toHaveLength(2);
  });

  it("verknüpft PayPal-Zahlung und Bankabbuchung statt doppelt zu zählen", async () => {
    const content = [
      "- **18.12.2026, 14:00** (PayPal): Zahlung – Du hast 29,90 € an DB Bahn bezahlt",
      "- **19.12.2026, 08:30** (N26): Lastschrift – 29,90 € bei PAYPAL *DBBAHN abgebucht",
    ].join("\n");

    const result = await ingestMarkdownContent(db, { content });
    expect(result.createdTransactions).toBe(1);
    expect(result.linkedTransactions).toBe(1);

    const allTxs = await db.select().from(transactions);
    expect(allTxs).toHaveLength(1);
    expect(allTxs[0].amountCents).toBe(2990);

    const sources = await db.select().from(transactionSources);
    expect(sources).toHaveLength(2);
    expect(sources.map((s) => s.relation).sort()).toEqual([
      "linked_paypal_debit",
      "primary",
    ]);
  });

  it("erhält manuelle Korrekturen bei erneutem Import und Karten-Settlement", async () => {
    const reservation =
      "- **18.12.2026, 18:00** (Trade Republic): Kartenreservierung – 45,00 € bei Shell vorgemerkt";
    await ingestMarkdownContent(db, { content: reservation });

    const [tx] = await db.select().from(transactions);
    expect(tx.status).toBe("pending_card");

    // User manually overrides merchant and category
    await db
      .update(transactions)
      .set({
        merchant: "Shell Tankstelle (Korrigiert)",
        categoryId: "cat_mobilitaet",
        manualOverrideFields: ["merchant", "categoryId"],
      })
      .where(eq(transactions.id, tx.id));

    // Final settlement arrives
    const withSettlement = [
      reservation,
      "- **19.12.2026, 09:00** (Trade Republic): Kartenzahlung – 45,00 € bei Shell bezahlt",
    ].join("\n");

    const run2 = await ingestMarkdownContent(db, { content: withSettlement });
    expect(run2.linkedTransactions).toBe(1);
    expect(run2.createdTransactions).toBe(0);

    const [updated] = await db.select().from(transactions);
    expect(updated.status).toBe("confirmed");
    expect(updated.merchant).toBe("Shell Tankstelle (Korrigiert)");
    expect(updated.categoryId).toBe("cat_mobilitaet");
  });

  it("importiert Bank-CSV idempotent inkl. Prüffällen bei fehlerhaften Zeilen", async () => {
    const csv = [
      "Buchungstag;Empfänger;Verwendungszweck;Betrag;Währung",
      "15.12.2026;REWE Markt;Einkauf;-34,50;EUR",
      "16.12.2026;Arbeitgeber;Gehalt Dezember;3.000,00;EUR",
      "ungueltig;Kaputt;Fehlt;abc;EUR",
    ].join("\n");

    const res1 = await importBankCsv(db, {
      csvContent: csv,
      accountProvider: "comdirect",
    });
    expect(res1.importedRows).toBe(2);
    expect(res1.reviewRows).toBe(1);

    const res2 = await importBankCsv(db, {
      csvContent: csv,
      accountProvider: "comdirect",
    });
    expect(res2.importedRows).toBe(0);
    expect(res2.skippedDuplicates).toBe(3);

    const raws = await db.select().from(rawNotifications);
    expect(raws).toHaveLength(3);
  });

  it("signiert und prüft Session-Tokens manipulationssicher", () => {
    const token = createSessionToken();
    expect(verifySessionToken(token)).toBe(true);
    expect(verifySessionToken(token + "tampered")).toBe(false);
    expect(verifySessionToken(undefined)).toBe(false);
  });

  it("wendet Händler-Regeln inkl. Kategorie und freiem Fixkosten-Intervall beim Import automatisch an", async () => {
    await db.insert(merchantRules).values({
      id: "rule_test_1",
      matchPattern: "sp kaufweise.de",
      normalizedMerchant: "Kaufweise",
      categoryId: "cat_lebensmittel",
      isRecurring: true,
      recurrenceIntervalValue: 3,
      recurrenceIntervalUnit: "months",
    });

    const content =
      "- **20.12.2026, 10:30** (Trade Republic): 20,55 € bei SP KAUFWEISE.DE ausgegeben.";
    await ingestMarkdownContent(db, { content });

    const [tx] = await db.select().from(transactions);
    expect(tx).toMatchObject({
      merchant: "Kaufweise",
      categoryId: "cat_lebensmittel",
      isRecurring: true,
      recurrenceIntervalValue: 3,
      recurrenceIntervalUnit: "months",
    });

    expect(formatRecurrenceLabel(true, 3, "months")).toBe("Vierteljährlich");
    expect(formatRecurrenceLabel(true, 2, "months")).toBe("Alle 2 Monate");
    expect(formatRecurrenceLabel(true, 1, "years")).toBe("Jährlich");
    expect(formatRecurrenceLabel(false, null, null)).toBe("Einmalig");
    expect(monthlyEquivalentCents(9000, 3, "months")).toBe(3000);
  });

  it("räumt veraltete Prüffälle aus markdown_watcher auf, wenn die Zeile korrigiert oder entfernt wurde", async () => {
    // 1. Defekte Zeile landet in der Prüfliste
    const broken =
      "- **ungültiges-datum** (Trade Republic): 3,25 € bei Nordhessen Arena Kassel ausgegeben.";
    const run1 = await ingestMarkdownContent(db, {
      content: broken,
      sourceType: "markdown_watcher",
    });
    expect(run1.reviewEntries).toBe(1);
    expect(run1.createdTransactions).toBe(0);

    // Außerdem ein Prüffall aus einem manuellen CSV-Import (darf NICHT angefasst werden)
    await importBankCsv(db, {
      csvContent:
        "Buchungstag;Empfänger;Verwendungszweck;Betrag;Währung\nungueltig;Kaputt;Fehlt;abc;EUR",
      accountProvider: "comdirect",
    });

    // 2. Zeile wird in Bankbenachrichtigungen.md korrigiert
    const fixed =
      "- **20.12.2026, 15:37** (Trade Republic): 3,25 € bei Nordhessen Arena Kassel ausgegeben.";
    const run2 = await ingestMarkdownContent(db, {
      content: fixed,
      sourceType: "markdown_watcher",
    });
    expect(run2.createdTransactions).toBe(1);
    expect(run2.reviewEntries).toBe(0);

    // Buchung existiert einmalig
    const allTxs = await db.select().from(transactions);
    expect(allTxs).toHaveLength(1);
    expect(allTxs[0].merchant).toBe("Nordhessen Arena Kassel");

    // Nur der CSV-Prüffall ist noch offen; der veraltete Markdown-Prüffall wurde auf ignored gesetzt
    const openReviews = await db
      .select()
      .from(rawNotifications)
      .where(eq(rawNotifications.parserStatus, "needs_review"));
    expect(openReviews).toHaveLength(1);
    expect(openReviews[0].rawText).toContain("ungueltig;Kaputt");
  });

  it("lässt offene Prüffälle bei einzelnen iPhone-Meldungen unberührt und räumt sie erst nach Korrektur in der Datei auf", async () => {
    const openReviews = async () =>
      (
        await db
          .select()
          .from(rawNotifications)
          .where(eq(rawNotifications.parserStatus, "needs_review"))
      ).map((r) => r.rawText);
    const fileReview =
      "- **ungültiges-datum** (Trade Republic): 3,25 € bei Arena ausgegeben.";
    const phoneReview =
      "- **kaputtes-datum** (Trade Republic): 4,50 € bei Kiosk ausgegeben.";
    const payment =
      "- **20.12.2026, 10:30** (Trade Republic): 20,55 € bei Rossmann ausgegeben.";

    await ingestMarkdownContent(db, {
      content: fileReview,
      sourceType: "markdown_watcher",
    });
    await ingestMarkdownContent(db, { content: phoneReview });
    await ingestMarkdownContent(db, { content: payment });
    expect((await openReviews()).sort()).toEqual([phoneReview, fileReview].sort());

    // Datei enthält die iPhone-Meldung (noch) nicht: Prüffall bleibt offen
    await ingestMarkdownContent(db, {
      content: [fileReview, payment].join("\n"),
      sourceType: "markdown_watcher",
    });
    expect(await openReviews()).toHaveLength(2);

    // Datei enthält sie, danach wird die Zeile entfernt: Prüffall ist veraltet
    await ingestMarkdownContent(db, {
      content: [fileReview, payment, phoneReview].join("\n"),
      sourceType: "markdown_watcher",
    });
    expect(await openReviews()).toHaveLength(2);
    await ingestMarkdownContent(db, {
      content: [fileReview, payment].join("\n"),
      sourceType: "markdown_watcher",
    });
    expect(await openReviews()).toEqual([fileReview]);
  });

  it("dedupliziert dieselbe Meldung aus iPhone-Webhook und Mac-Watcher trotz Formatabweichung (Klammern/NBSP)", async () => {
    // 1. iPhone-Kurzbefehl sendet mit eckigen Klammern und normalem Leerzeichen
    const iphonePayload =
      "- **[21.12.2026, 12:59] ** (Trade Republic): 1,98 € bei Rossmann ausgegeben.";
    const run1 = await ingestMarkdownContent(db, { content: iphonePayload });
    expect(run1.createdTransactions).toBe(1);
    expect(run1.linkedTransactions).toBe(0);

    // 2. Mac-Watcher synchronisiert Bankbenachrichtigungen.md ohne Klammern und mit geschütztem Leerzeichen (NBSP)
    const macPayload =
      "- **21.12.2026, 12:59** (Trade Republic): 1,98\u00A0€ bei Rossmann ausgegeben.";
    const run2 = await ingestMarkdownContent(db, { content: macPayload });
    expect(run2.createdTransactions).toBe(0);
    expect(run2.linkedTransactions).toBe(1);

    const allTxs = await db.select().from(transactions);
    expect(allTxs).toHaveLength(1);
    expect(allTxs[0]).toMatchObject({
      merchant: "Rossmann",
      amountCents: 198,
    });

    const sources = await db.select().from(transactionSources);
    expect(sources).toHaveLength(2);
    expect(sources.map((s) => s.relation).sort()).toEqual([
      "duplicate_provider",
      "primary",
    ]);
  });

  it("dedupliziert iPhone-Webhook mit (App) und Obsidian-Zeile mit (): App ... ohne 12:00-Duplikate und heilt Alt-Einträge", async () => {
    // 1. iPhone-Webhook mit (Trade Republic)
    const webhookLine =
      "- **28.12.2026, 12:48** (Trade Republic): 127,32 € bei IKEA ausgegeben.";
    const run1 = await ingestMarkdownContent(db, { content: webhookLine });
    expect(run1.createdTransactions).toBe(1);

    // 2. Mac-Watcher mit leerem () und führendem App-Namen im Text
    const obsidianLine =
      "- **28.12.2026, 12:48** (): Trade Republic 127,32\u00A0€ bei IKEA ausgegeben.";
    const run2 = await ingestMarkdownContent(db, { content: obsidianLine });
    expect(run2.createdTransactions).toBe(0);
    expect(run2.linkedTransactions).toBe(1);

    const allTxs = await db.select().from(transactions);
    expect(allTxs).toHaveLength(1);
    expect(allTxs[0].occurredAt.toISOString()).toBe("2026-12-28T11:48:00.000Z");

    // 3. Alt-Eintrag mit kaputtem sourceApp ", 13:30" und 12:00-Zeitstempel wird in-place geheilt
    const legacyRawText =
      "- **28.12.2026, 13:30** (): Trade Republic 7,60\u00A0€ bei Bauhaus ausgegeben.";
    await db.insert(rawNotifications).values({
      id: "raw_legacy_bauhaus",
      entryKey: "legacy_broken_key_bauhaus",
      contentHash: "legacy_hash",
      occurrenceRank: 1,
      sourceApp: ", 13:30",
      receivedAt: new Date("2026-12-28T11:00:00.000Z"),
      title: "",
      rawText: legacyRawText,
      parserStatus: "parsed",
    });
    await db.insert(transactions).values({
      id: "tx_legacy_bauhaus",
      occurredAt: new Date("2026-12-28T11:00:00.000Z"),
      amountCents: 760,
      currency: "EUR",
      type: "expense",
      merchant: "Bauhaus",
      note: "",
      categoryId: "cat_sonstiges",
      accountId: "acc_trade_republic",
      status: "confirmed",
      isManual: false,
      manualOverrideFields: [],
      isRecurring: false,
      isDemo: false,
    });
    await db.insert(transactionSources).values({
      id: "src_legacy_bauhaus",
      transactionId: "tx_legacy_bauhaus",
      rawNotificationId: "raw_legacy_bauhaus",
      relation: "primary",
    });

    const run3 = await ingestMarkdownContent(db, { content: legacyRawText });
    expect(run3.createdTransactions).toBe(0);

    const [healedTx] = await db
      .select()
      .from(transactions)
      .where(eq(transactions.id, "tx_legacy_bauhaus"));
    expect(healedTx.occurredAt.toISOString()).toBe("2026-12-28T12:30:00.000Z");

    const [healedRaw] = await db
      .select()
      .from(rawNotifications)
      .where(eq(rawNotifications.id, "raw_legacy_bauhaus"));
    expect(healedRaw.sourceApp).toBe("Trade Republic");

    // 4. Wenn neben dem kaputten 12:00-Alt-Eintrag bereits der echte Webhook-Zwilling existiert
    // (wie bei Ole Fahrig / Payment to Qick 25 VAT), wird das 12:00-Duplikat beim Heilen entfernt
    const twinRawText =
      "- **29.12.2026, 00:49** (): N26 Deine Zahlung über 1,75 € bei Payment to Qick 25 VAT war erfolgreich.";
    await ingestMarkdownContent(db, {
      content:
        "- **29.12.2026, 00:49** (N26): Deine Zahlung über 1,75 € bei Payment to Qick 25 VAT war erfolgreich.",
    });
    await db.insert(rawNotifications).values({
      id: "raw_legacy_qick",
      entryKey: "legacy_broken_key_qick",
      contentHash: "legacy_hash_qick",
      occurrenceRank: 1,
      sourceApp: ", 00:49",
      receivedAt: new Date("2026-12-29T11:00:00.000Z"),
      title: "",
      rawText: twinRawText,
      parserStatus: "parsed",
    });
    await db.insert(transactions).values({
      id: "tx_legacy_qick_dup",
      occurredAt: new Date("2026-12-29T11:00:00.000Z"),
      amountCents: 175,
      currency: "EUR",
      type: "expense",
      merchant: "Payment to Qick 25 VAT",
      note: "",
      categoryId: "cat_sonstiges",
      accountId: "acc_n26",
      status: "confirmed",
      isManual: false,
      manualOverrideFields: [],
      isRecurring: false,
      isDemo: false,
    });
    await db.insert(transactionSources).values({
      id: "src_legacy_qick",
      transactionId: "tx_legacy_qick_dup",
      rawNotificationId: "raw_legacy_qick",
      relation: "primary",
    });

    await ingestMarkdownContent(db, { content: twinRawText });
    const qickTxs = (await db.select().from(transactions)).filter(
      (t) => t.merchant === "Payment to Qick 25 VAT"
    );
    expect(qickTxs).toHaveLength(1);
    expect(qickTxs[0].occurredAt.toISOString()).toBe("2026-12-28T23:49:00.000Z");
  });

  it("ignoriert PayPal-Abbuchungen auf Bankkonten auch ohne vorherige PayPal-Mitteilung", async () => {
    const content = [
      "- **28.12.2026, 12:08** (N26): Dein Konto wird am 29 Dez. 2026 mit 5,00 € belastet für die Zahlung an PayPal Europe S.a.r.l. et Cie S.C.A.",
      "- **29.12.2026, 08:15** (N26): Eine Lastschrift über 5,00 € an PayPal Europe S.a.r.l. et Cie S.C.A. wurde von deinem Konto eingezogen.",
      "- **28.12.2026, 15:29** (PayPal): Sie haben 5,00 € EUR an Manuel Drath gesendet",
    ].join("\n");

    const res = await ingestMarkdownContent(db, { content });
    expect(res.createdTransactions).toBe(1);
    expect(res.ignoredEntries).toBe(2);

    const allTxs = await db.select().from(transactions);
    expect(allTxs).toHaveLength(1);
    expect(allTxs[0]).toMatchObject({
      accountId: "acc_paypal",
      amountCents: 500,
      merchant: "Manuel Drath",
    });
  });
});
