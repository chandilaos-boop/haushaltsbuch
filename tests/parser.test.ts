import { describe, it, expect } from "vitest";
import { parseNotificationsMarkdown } from "@/lib/importer/markdown-reader";
import { parseNotification } from "@/lib/parser/notification-parser";

describe("Markdown-Reader & Provider-Parser", () => {
  it("erkennt das beobachtete reale Obsidian-Format inkl. leerem Testeintrag, N26 und Trade Republic", () => {
    const realObserved = [
      "- **19.12.2026, 22:03** (): ",
      "- **20.12.2026, 08:21N26** (): Deine Zahlung über 22,00 € bei APPLE.COM/BILL war erfolgreich.",
      "- **20.12.2026, 10:30** (Trade Republic): 20,55 € bei SP KAUFWEISE.DE ausgegeben.",
    ].join("\n");
    const read = parseNotificationsMarkdown(realObserved);
    expect(read.entries).toHaveLength(3);
    expect(read.entries[0].format).toBe("obsidian_bullet");

    const parsedEmpty = parseNotification(read.entries[0]);
    expect(parsedEmpty.status).toBe("needs_review");

    expect(read.entries[1].sourceApp).toBe("N26");
    expect(read.entries[1].parseWarning).toBeUndefined();
    const parsedN26 = parseNotification(read.entries[1]);
    expect(parsedN26).toMatchObject({
      status: "parsed",
      provider: "n26",
      accountId: "acc_n26",
      amountCents: 2200,
      currency: "EUR",
      type: "expense",
      txStatus: "confirmed",
      merchant: "APPLE.COM/BILL",
      categoryId: "cat_abos",
    });

    expect(read.entries[2].sourceApp).toBe("Trade Republic");
    const parsedTR = parseNotification(read.entries[2]);
    expect(parsedTR).toMatchObject({
      status: "parsed",
      provider: "trade_republic",
      accountId: "acc_trade_republic",
      amountCents: 2055,
      currency: "EUR",
      type: "expense",
      txStatus: "confirmed",
      merchant: "SP KAUFWEISE.DE",
    });
  });

  it("parst N26, comdirect, Trade Republic, PayPal sowie Semikolon-Format und Mehrzeiler", () => {
    const sample = [
      "# Bankbenachrichtigungen",
      "- **19.12.2026, 09:15** (N26): Kartenzahlung – Du hast 24,90 € bei REWE Markt bezahlt.",
      "- **19.12.2026, 10:00** (comdirect): Gehaltseingang – +3.000,00 € von Arbeitgeber erhalten.",
      "- **19.12.2026, 12:30** (Trade Republic): Kartenreservierung – 49,00 € bei Shell Tankstelle vorgemerkt.",
      "19.12.2026 14:10;PayPal;Zahlung gesendet;Du hast 19,99 € an Spotify AB bezahlt",
      "- **19.12.2026, 15:00** (comdirect): photoTAN – Dein Bestätigungscode lautet 123456.",
      "- **19.12.2026, 16:00** (PayPal): Erstattung erhalten",
      "  Du hast eine Erstattung über 12,50 € von Zalando erhalten.",
      "- **19.12.2026, 17:00** (comdirect): Umbuchung – 500,00 € an Trade Republic überwiesen.",
    ].join("\n");

    const read = parseNotificationsMarkdown(sample);
    expect(read.entries).toHaveLength(7);

    const p0 = parseNotification(read.entries[0]);
    expect(p0).toMatchObject({
      status: "parsed",
      provider: "n26",
      amountCents: 2490,
      currency: "EUR",
      type: "expense",
      txStatus: "confirmed",
      categoryId: "cat_lebensmittel",
    });

    const p1 = parseNotification(read.entries[1]);
    expect(p1).toMatchObject({
      status: "parsed",
      provider: "comdirect",
      amountCents: 300000,
      type: "income",
      categoryId: "cat_gehalt",
    });

    const p2 = parseNotification(read.entries[2]);
    expect(p2).toMatchObject({
      status: "parsed",
      provider: "trade_republic",
      amountCents: 4900,
      type: "expense",
      txStatus: "pending_card",
    });

    const p3 = parseNotification(read.entries[3]);
    expect(p3).toMatchObject({
      status: "parsed",
      provider: "paypal",
      amountCents: 1999,
      type: "expense",
      categoryId: "cat_abos",
    });

    // Security / photoTAN ignored
    const p4 = parseNotification(read.entries[4]);
    expect(p4.status).toBe("ignored");

    // Multiline refund
    const p5 = parseNotification(read.entries[5]);
    expect(p5).toMatchObject({
      status: "parsed",
      provider: "paypal",
      amountCents: 1250,
      type: "refund",
    });

    // Internal transfer
    const p6 = parseNotification(read.entries[6]);
    expect(p6).toMatchObject({
      status: "parsed",
      type: "transfer",
    });
  });

  it("rät niemals bei mehrdeutigen Beträgen", () => {
    const parsed = parseNotification({
      sourceApp: "N26",
      title: "Hinweis",
      rawText: "Option A kostet 15,00 € und Option B kostet 29,00 €.",
    });
    expect(parsed.status).toBe("needs_review");
  });

  it("akzeptiert geklammerte Zeitstempel wie **[20.12.2026, 15:37] ** ohne Prüffall", () => {
    const sample = [
      "- **[20.12.2026, 15:37] ** (Trade Republic): 3,25 € bei Nordhessen Arena Kassel ausgegeben.",
      "- **[20.12.2026, 08:21]N26** (): Deine Zahlung über 22,00 € bei APPLE.COM/BILL war erfolgreich.",
    ].join("\n");

    const read = parseNotificationsMarkdown(sample);
    expect(read.entries).toHaveLength(2);
    expect(read.entries[0].parseWarning).toBeUndefined();
    expect(read.entries[0].sourceApp).toBe("Trade Republic");

    const p0 = parseNotification(read.entries[0]);
    expect(p0).toMatchObject({
      status: "parsed",
      provider: "trade_republic",
      accountId: "acc_trade_republic",
      amountCents: 325,
      currency: "EUR",
      type: "expense",
      merchant: "Nordhessen Arena Kassel",
    });

    expect(read.entries[1].parseWarning).toBeUndefined();
    expect(read.entries[1].sourceApp).toBe("N26");
    const p1 = parseNotification(read.entries[1]);
    expect(p1).toMatchObject({
      status: "parsed",
      provider: "n26",
      amountCents: 2200,
      merchant: "APPLE.COM/BILL",
    });
  });

  it("erkennt comdirect 'hat X EUR ... angefragt' als Ausgabe inkl. Händler und ignoriert TR-Werbung", () => {
    const sample = [
      "- **21.12.2026, 18:53** (comdirect): FAC Events & Verl hat 20,50 EUR am 21.12.2026 um 18:53 angefragt.",
      "- **21.12.2026, 15:28** (Trade Republic): Schenke Aktien und ETFs, rechtzeitig zu Weihnachten. Investieren birgt Risiken.",
    ].join("\n");

    const read = parseNotificationsMarkdown(sample);
    expect(read.entries).toHaveLength(2);

    const p0 = parseNotification(read.entries[0]);
    expect(p0).toMatchObject({
      status: "parsed",
      provider: "comdirect",
      accountId: "acc_comdirect",
      amountCents: 2050,
      currency: "EUR",
      type: "expense",
      txStatus: "confirmed",
      merchant: "FAC Events & Verl",
    });

    const p1 = parseNotification(read.entries[1]);
    expect(p1.status).toBe("ignored");
  });

  it("ignoriert N26-Anmeldeversuche sowie Trade-Republic-Bestätigungs- und Zins-Hinweise", () => {
    const sample = [
      "- **23.12.2026, 13:41** (N26): Überprüfe die Aktivitätsdetails. Wenn es sich bei diesem Anmeldeversuch nicht um dich handelt, folge den Schritten in deiner N26 App, um dein Konto zu schützen.",
      "- **23.12.2026, 13:31** (Trade Republic): Tippe hier, um zu bestätigen.",
      "- **23.12.2026, 10:37** (Trade Republic): Ab heute erhältst du den neuen EZB-Zinssatz von 2,75 %. Kapitalverlust möglich.",
      "- **23.12.2026, 10:40** (Trade Republic): Investiere in deine Lieblingsunternehmen und profitiere von deren Wachstum. Kapitalverlust möglich.",
    ].join("\n");

    const read = parseNotificationsMarkdown(sample);
    expect(read.entries).toHaveLength(4);
    for (const entry of read.entries) {
      expect(parseNotification(entry).status).toBe("ignored");
    }
  });
});
