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

    // Self-transfers by owner name (N26 outgoing + Trade Republic incoming)
    const pSelfOut = parseNotification({
      sourceApp: "N26",
      title: "N26",
      rawText:
        "- **31.12.2026, 09:16** (N26): N26 | Jan-Hendrik Pfleging hat deine Überweisung über 500 € erhalten",
    });
    expect(pSelfOut).toMatchObject({
      status: "parsed",
      type: "transfer",
      amountCents: 50000,
      merchant: "Jan-Hendrik Pfleging",
      categoryId: "cat_transfer",
    });

    const pSelfIn = parseNotification({
      sourceApp: "Trade Republic",
      title: "Überweisung erhalten",
      rawText:
        "Du hast 500,00 € von Jan-Hendrik Pfleging erhalten",
    });
    expect(pSelfIn).toMatchObject({
      status: "parsed",
      type: "transfer",
      amountCents: 50000,
      merchant: "Jan-Hendrik Pfleging",
      categoryId: "cat_transfer",
    });
  });

  it("parst reale PayPal-Push-Meldung mit Titel 'Du hast erhalten 15,00 € EUR | von Julian Pfleging'", () => {
    const sample =
      "- **25.12.2026, 11:41** (PayPal): Du hast erhalten 15,00 € EUR | von Julian Pfleging";
    const read = parseNotificationsMarkdown(sample);
    expect(read.entries).toHaveLength(1);

    const parsed = parseNotification(read.entries[0]);
    expect(parsed).toMatchObject({
      status: "parsed",
      provider: "paypal",
      accountId: "acc_paypal",
      amountCents: 1500,
      currency: "EUR",
      type: "income",
      merchant: "Julian Pfleging",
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

  it("erkennt PayPal-Mitteilungen mit Titel | Text (Geldeingang und Einkauf) sowie leeren Titel", () => {
    const sample = [
      "- **25.12.2026, 11:41** (PayPal): Du hast erhalten 15,00 € EUR | von Julian Pfleging",
      "- **23.12.2026, 17:23** (PayPal): Ihr Einkauf bei Google | Ihre €14,99 EUR-Zahlung war erfolgreich. Gute Neuigkeiten! Für diesen Einkauf stehen noch 7 Punkte aus.",
      "- **23.12.2026, 16:12** (PayPal): Ihr Einkauf bei Google Paym... | Ihre €5,49 EUR-Zahlung war erfolgreich.",
      "- **24.12.2026, 12:40** (Trade Republic):  | 8,83 € bei EDEKA ausgegeben.",
    ].join("\n");

    const read = parseNotificationsMarkdown(sample);
    expect(read.entries).toHaveLength(4);

    const p0 = parseNotification(read.entries[0]);
    expect(p0).toMatchObject({
      status: "parsed",
      provider: "paypal",
      accountId: "acc_paypal",
      amountCents: 1500,
      currency: "EUR",
      type: "income",
      txStatus: "confirmed",
      merchant: "Julian Pfleging",
    });

    const p1 = parseNotification(read.entries[1]);
    expect(p1).toMatchObject({
      status: "parsed",
      provider: "paypal",
      accountId: "acc_paypal",
      amountCents: 1499,
      currency: "EUR",
      type: "expense",
      txStatus: "confirmed",
      merchant: "Google",
    });

    const p2 = parseNotification(read.entries[2]);
    expect(p2).toMatchObject({
      status: "parsed",
      provider: "paypal",
      accountId: "acc_paypal",
      amountCents: 549,
      currency: "EUR",
      type: "expense",
      txStatus: "confirmed",
      merchant: "Google Paym",
    });

    const p3 = parseNotification(read.entries[3]);
    expect(p3).toMatchObject({
      status: "parsed",
      provider: "trade_republic",
      amountCents: 883,
      currency: "EUR",
      type: "expense",
      merchant: "EDEKA",
      categoryId: "cat_lebensmittel",
    });
  });

  it("zerlegt leere Klammern () mit Uhrzeit korrekt (kein Backtracking auf ', 15:29' / 12:00) und erkennt führende App-Namen + Euro", () => {
    const sample = [
      '- **28.12.2026, 12:48** (): Trade Republic 127,32 € bei IKEA ausgegeben.',
      '- **27.12.2026, 21:09** (): N26 Deine Zahlung über 98,99 € bei APPLE.COM/BILL war erfolgreich.',
      '- **28.12.2026, 15:29** (): PayPal Hiltrud Pfleging: "Ikea"',
      '- **28.12.2026, 15:29** (PayPal): Du hast erhalten 36,36 € EUR | Hiltrud Pfleging: "Ikea"',
      '- **26.12.2026, 21:40** (): comdirect Ihre Kartenverfügung über 22,00 Euro war erfolgreich.',
      '- **26.12.2026, 22:18** (): comdirect Sie haben eine Gutschrift über 100,00 Euro.',
    ].join("\n");

    const read = parseNotificationsMarkdown(sample);
    expect(read.entries).toHaveLength(6);

    // Uhrzeiten dürfen nicht auf 12:00 zurückfallen und sourceApp darf nie ", HH:MM" sein
    expect(read.entries[0].sourceApp).toBe("Trade Republic");
    expect(read.entries[0].receivedAt.toISOString()).toBe("2026-12-28T11:48:00.000Z");
    expect(parseNotification(read.entries[0])).toMatchObject({
      status: "parsed",
      provider: "trade_republic",
      amountCents: 12732,
      merchant: "IKEA",
    });

    expect(read.entries[1].sourceApp).toBe("N26");
    expect(read.entries[1].receivedAt.toISOString()).toBe("2026-12-27T20:09:00.000Z");
    expect(parseNotification(read.entries[1])).toMatchObject({
      status: "parsed",
      provider: "n26",
      amountCents: 9899,
      merchant: "APPLE.COM/BILL",
    });

    expect(read.entries[2].sourceApp).toBe("PayPal");
    expect(read.entries[2].receivedAt.toISOString()).toBe("2026-12-28T14:29:00.000Z");
    expect(parseNotification(read.entries[2])).toMatchObject({
      status: "needs_review",
      provider: "paypal",
    });

    expect(read.entries[3].sourceApp).toBe("PayPal");
    expect(parseNotification(read.entries[3])).toMatchObject({
      status: "parsed",
      provider: "paypal",
      amountCents: 3636,
      currency: "EUR",
      type: "income",
      merchant: 'Hiltrud Pfleging: "Ikea"',
    });

    expect(read.entries[4].sourceApp).toBe("comdirect");
    expect(parseNotification(read.entries[4])).toMatchObject({
      status: "parsed",
      provider: "comdirect",
      amountCents: 2200,
      currency: "EUR",
      type: "expense",
    });

    expect(read.entries[5].sourceApp).toBe("comdirect");
    expect(parseNotification(read.entries[5])).toMatchObject({
      status: "parsed",
      provider: "comdirect",
      amountCents: 10000,
      currency: "EUR",
      type: "income",
    });
  });

  it("ignoriert Vorankündigungen von Lastschriften, aber nicht die tatsächliche Abbuchung", () => {
    const read = parseNotificationsMarkdown(
      [
        "- **30.12.2026, 10:42** (N26): Bevorstehende Abbuchung | Dein Konto wird am 04 Jan. 2027 mit 339,86 € belastet für die Zahlung an KREDITANSTALT FUER WIEDERAUFBAU.",
        "- **21.12.2026, 09:33** (N26): Dein Konto wird am 23 Dez. 2026 mit 19,99 € belastet für die Zahlung an freenet DLS GmbH.",
        "- **28.12.2026, 12:08** (): N26 Dein Konto wird am 29 Dez. 2026 mit 5,00 € belastet für die Zahlung an PayPal Europe S.a.r.l. et Cie S.C.A.",
        "- **04.01.2027, 08:00** (N26): Lastschrift | Dein Konto wurde mit 339,86 € belastet für die Zahlung an KREDITANSTALT FUER WIEDERAUFBAU.",
      ].join("\n")
    );
    expect(read.entries).toHaveLength(4);

    for (const entry of read.entries.slice(0, 3)) {
      expect(parseNotification(entry)).toMatchObject({
        status: "ignored",
        provider: "n26",
        reason: "Vorankündigung einer Abbuchung (noch nicht gebucht)",
      });
    }
    expect(parseNotification(read.entries[3])).toMatchObject({
      status: "parsed",
      type: "expense",
      amountCents: 33986,
    });
  });

  it("erkennt das Gehalt vom Land Hessen", () => {
    const read = parseNotificationsMarkdown(
      "- **30.12.2026, 09:04** (N26): N26 | Du hast 2.000,00 € von Hessisches Competence Center fur Neue Verwaltungssteuerung erhalten."
    );
    expect(parseNotification(read.entries[0])).toMatchObject({
      status: "parsed",
      type: "income",
      amountCents: 200000,
      merchant: "Land Hessen",
      categoryId: "cat_gehalt",
    });
  });

  it("unterscheidet Sparplan (Investition) eindeutig von Transfer, kategorisiert Zinsen/Saveback/Verkäufe und schreibt Universität Kassel mit Ä", () => {
    const sample = [
      "- **02.12.2026, 10:00** (Trade Republic): Sparplan ausgeführt – 250,00 € in Vanguard FTSE All-World investiert.",
      "- **01.12.2026, 09:00** (Trade Republic): Einzahlung auf Trade Republic über 500,00 € erhalten.",
      "- **01.12.2026, 12:00** (Trade Republic): Zinsen erhalten: 14,32 € Zinsgutschrift.",
      "- **01.12.2026, 12:05** (Trade Republic): Saveback Bonus erhalten: 9,19 €.",
      "- **10.12.2026, 15:00** (PayPal): Du hast erhalten 45,00 € EUR | Kleinanzeigen Verkauf Fahrradhelm",
      "- **07.12.2026, 11:00** (N26): Lastschrift über 15,00 € an Universitaet Kassel bezahlt.",
    ].join("\n");

    const read = parseNotificationsMarkdown(sample);
    expect(read.entries).toHaveLength(6);

    expect(parseNotification(read.entries[0])).toMatchObject({
      status: "parsed",
      type: "investment",
      categoryId: "cat_investitionen",
      amountCents: 25000,
    });
    expect(parseNotification(read.entries[1])).toMatchObject({
      status: "parsed",
      type: "transfer",
      categoryId: "cat_transfer",
      amountCents: 50000,
    });
    expect(parseNotification(read.entries[2])).toMatchObject({
      status: "parsed",
      type: "income",
      categoryId: "cat_kapitalertraege",
      amountCents: 1432,
    });
    expect(parseNotification(read.entries[3])).toMatchObject({
      status: "parsed",
      type: "income",
      categoryId: "cat_bonusprogramme",
      amountCents: 919,
    });
    expect(parseNotification(read.entries[4])).toMatchObject({
      status: "parsed",
      type: "income",
      categoryId: "cat_verkaeufe",
      amountCents: 4500,
    });
    expect(parseNotification(read.entries[5])).toMatchObject({
      status: "parsed",
      type: "expense",
      merchant: "Universität Kassel",
      amountCents: 1500,
    });
  });

  it("erfasst die monatliche Zinszahlung von Trade Republic als Einnahme, Zinswerbung aber nicht", () => {
    const { entries } = parseNotificationsMarkdown(
      [
        "- **31.12.2026, 11:25** (Trade Republic): Erhalte 5 % Zinsen | Lade deine Freunde zu Trade Republic ein. Kapitalverlust möglich. AGB gelten.",
        "- **01.01.2027, 09:37** (Trade Republic): Du hast 0,72 € Zinsen erhalten | Deine monatliche Auszahlung ist da.",
      ].join("\n")
    );
    expect(parseNotification(entries[0]).status).toBe("ignored");
    expect(parseNotification(entries[1])).toMatchObject({
      status: "parsed",
      type: "income",
      amountCents: 72,
      accountId: "acc_trade_republic",
      categoryId: "cat_kapitalertraege",
      merchant: "Trade Republic Zinsen",
    });
  });

  it("ignoriert Aufforderungen zur Zahlungsbestätigung (3DS/Freigabe), bucht aber die anschließende Zahlung", () => {
    const { entries } = parseNotificationsMarkdown(
      [
        "- **01.01.2027, 22:38** (Trade Republic): Zahlung bestätigen | Bitte bestätige deine Kartenzahlung für 26,98 € bei Cyberport SE",
        "- **01.01.2027, 22:44** (Trade Republic): Cyberport.de | 26,98 € bei Cyberport.de ausgegeben.",
        "- **31.12.2026, 09:18** (Trade Republic): Zahlung bestätigen | Bitte bestätige deine Kartenzahlung für 103,95 € bei NANOBIKE",
        "- **31.12.2026, 09:18** (Trade Republic): NANOBIKE | 103,95 € bei NANOBIKE ausgegeben.",
        "- **02.01.2027, 08:10** (N26): Kartenzahlung freigeben | Bitte gib deine Kartenzahlung über 19,99 € frei.",
      ].join("\n")
    );
    expect(entries).toHaveLength(5);

    expect(parseNotification(entries[0])).toMatchObject({
      status: "ignored",
      provider: "trade_republic",
    });
    expect(parseNotification(entries[1])).toMatchObject({
      status: "parsed",
      provider: "trade_republic",
      type: "expense",
      amountCents: 2698,
      merchant: "Cyberport.de",
    });
    expect(parseNotification(entries[2])).toMatchObject({
      status: "ignored",
      provider: "trade_republic",
    });
    expect(parseNotification(entries[3])).toMatchObject({
      status: "parsed",
      provider: "trade_republic",
      type: "expense",
      amountCents: 10395,
      merchant: "NANOBIKE",
    });
    expect(parseNotification(entries[4])).toMatchObject({
      status: "ignored",
      provider: "n26",
    });
  });
});
