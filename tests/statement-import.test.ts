import { describe, expect, it } from "vitest";
import { createDatabase } from "@/db/client";
import { transactions } from "@/db/schema";
import { ingestMarkdownContent } from "@/lib/importer/ingest-service";
import {
  decodeStatementBuffer,
  importBankCsv,
} from "@/lib/importer/csv-importer";
import { parseTradeRepublicPdfPages } from "@/lib/importer/tr-pdf-parser";

describe("Bank statement CSV & PDF importer", () => {
  it("parses PayPal CSV, filters counter-entries, and links bank debits (including partial funding)", async () => {
    const { db, close } = await createDatabase("pglite://memory");
    try {
      const ppCsv = [
        '"Datum","Uhrzeit","Zeitzone","Name","Typ","Status","Währung","Brutto","Gebühr","Netto","Absender E-Mail-Adresse","Empfänger E-Mail-Adresse","Transaktionscode","Lieferadresse","Adress-Status","Artikelbezeichnung","Artikelnummer","Versand- und Bearbeitungsgebühr","Versicherungsbetrag","Umsatzsteuer","Option 1 Name","Option 1 Wert","Option 2 Name","Option 2 Wert","Zugehöriger Transaktionscode","Rechnungsnummer","Zollnummer","Anzahl","Empfangsnummer","Guthaben","Adresszeile 1","Adresszusatz","Ort","Bundesland","PLZ","Land","Telefon","Betreff","Hinweis","Ländervorwahl","Auswirkung auf Guthaben"',
        '"04.12.2026","14:43:41","CET","Max Muster","Allgemeine Zahlung","Abgeschlossen","EUR","25,00","0,00","25,00","max@example.com","owner@example.com","TX1","","","Geschenk","","","","0,00","","","","","","","","","","25,00","","","","","","","","","","Geschenk","","Haben"',
        '"14.12.2026","14:04:30","CET","Max Muster","Handyzahlung","Abgeschlossen","EUR","-87,00","0,00","-87,00","owner@example.com","max@example.com","TX2","","","Geschenk","","","","0,00","","","","","","","","","","-3,54","","","","","","","","","","Geschenk","","Soll"',
        '"14.12.2026","14:04:30","CET","","Bankgutschrift auf PayPal-Konto ","Ausstehend","EUR","3,54","0,00","3,54","","owner@example.com","TX3","","","","","","","0,00","","","","","TX2","","","","","0,00","","","","","","","","","","","Haben"',
        '"16.12.2026","07:57:54","CET","Google","Zahlung im Einzugsverfahren","Abgeschlossen","EUR","-3,99","0,00","-3,99","owner@example.com","google@example.com","TX4","","","Film","","","","0,00","","","","","","","","","","0,01","","","","","","","","Film","","","Soll"',
        '"16.12.2026","07:57:54","CET","","Bankgutschrift auf PayPal-Konto ","Ausstehend","EUR","3,99","0,00","3,99","","owner@example.com","TX5","","","","","","","0,00","","","","","TX4","","","","","4,00","","","","","","","","","","","Haben"',
      ].join("\n");

      const ppRes = await importBankCsv(db, {
        csvContent: ppCsv,
        accountProvider: "auto",
        monthFilter: "2026-12",
      });
      expect(ppRes.detectedProvider).toBe("paypal");
      expect(ppRes.importedRows).toBe(3);
      expect(ppRes.skippedIgnored).toBe(2);
      expect(ppRes.reviewRows).toBe(0);

      // N26 debit for -3.99 and comdirect partial debit for -3.54 should both link cleanly
      const n26Csv = [
        '"Booking Date","Value Date","Partner Name","Partner Iban",Type,"Payment Reference","Account Name","Amount (EUR)","Original Amount","Original Currency","Exchange Rate"',
        '2026-12-17,2026-12-17,"PayPal Europe S.a.r.l. et Cie S.C.A",LU89751000135104200E,"Direct Debit","1055/PP/. Google",Hauptkonto,-3.99,,,',
      ].join("\n");

      const n26Res = await importBankCsv(db, {
        csvContent: n26Csv,
        accountProvider: "auto",
        monthFilter: "2026-12",
      });
      expect(n26Res.detectedProvider).toBe("n26");
      expect(n26Res.importedRows).toBe(0);
      expect(n26Res.linkedRows).toBe(1);

      const cdCsv = [
        ';',
        '"Umsätze Girokonto";"Zeitraum: 01.12.2026 - 23.12.2026";',
        '"Neuer Kontostand";"100,00 EUR";',
        '',
        '"Buchungstag";"Wertstellung (Valuta)";"Vorgang";"Buchungstext";"Umsatz in EUR";',
        '"16.12.2026";"16.12.2026";"Lastschrift / Belastung";"Auftraggeber: PayPal Europe S.a.r.l. et Cie S.C.A Buchungstext: 1055/PP/. Ihr Einkauf bei Ref. 123";"-3,54";',
        '"Alter Kontostand";"103,54 EUR";',
      ].join("\n");

      const cdRes = await importBankCsv(db, {
        csvContent: cdCsv,
        accountProvider: "auto",
        monthFilter: "2026-12",
      });
      expect(cdRes.detectedProvider).toBe("comdirect");
      expect(cdRes.importedRows).toBe(0);
      expect(cdRes.linkedRows).toBe(1);

      const allTx = await db.select().from(transactions);
      expect(allTx).toHaveLength(3);
    } finally {
      await close();
    }
  }, 15_000);

  it("handles Latin-1 comdirect CSV, self-transfers, push reconciliation, and preserves identical same-day charges", async () => {
    const { db, close } = await createDatabase("pglite://memory");
    try {
      // Simulate existing push notification from Dec 21
      await ingestMarkdownContent(db, {
        content:
          "- **21.12.2026, 18:53** (comdirect): FAC Events & Verl hat 20,50 EUR am 21.12.2026 um 18:53 angefragt.",
        sourceType: "markdown_watcher",
      });

      // Latin-1 encoded comdirect CSV with umlauts, preamble, pending ("offen"), self-transfer, and booked push match
      const latin1String = [
        ';',
        '"Umsätze Girokonto";"Zeitraum: 01.12.2026 - 23.12.2026";',
        '"Neuer Kontostand";"113,69 EUR";',
        '',
        '"Buchungstag";"Wertstellung (Valuta)";"Vorgang";"Buchungstext";"Umsatz in EUR";',
        '"offen";"--";"Kartenverfügung";"Kto/IBAN: 978163376700  Buchungstext: ALDI Nord Kassel DEU 2026-12-22T16:24:41";"-84,67";',
        '"23.12.2026";"23.12.2026";"Lastschrift / Belastung";"Auftraggeber: SUMUP *FAC EVENTS & VERL Buchungstext: SUMUP *FAC EVENTS & VERL, KASSEL DE Ref. 1";"-20,50";',
        '"21.12.2026";"19.12.2026";"Übertrag / Überweisung - Echtzeit";"Empfänger: Alex BeispielKto/IBAN: DE62100123450193607601 BLZ/BIC: TRBKDEBB Ref. 2";"-500,00";',
        '"01.12.2026";"01.12.2026";"Übertrag / Überweisung - Echtzeit";"Auftraggeber: Alex Beispiel Buchungstext: Gesendet mit N26 Ref. 3";"550,00";',
        '"Alter Kontostand";"309,28 EUR";',
      ].join("\n");

      const latin1Bytes = Uint8Array.from(
        Array.from(latin1String, (ch) => ch.charCodeAt(0) & 0xff)
      );
      const decoded = decodeStatementBuffer(latin1Bytes);
      expect(decoded).toContain("Umsätze Girokonto");

      const cdRes = await importBankCsv(db, {
        csvContent: decoded,
        accountProvider: "auto",
        monthFilter: "2026-12",
      });
      expect(cdRes.detectedProvider).toBe("comdirect");
      expect(cdRes.importedRows).toBe(3); // ALDI pending + 2 self-transfers
      expect(cdRes.linkedRows).toBe(1); // FAC Events reconciled with Dec 21 push
      expect(cdRes.reviewRows).toBe(0);

      // N26 CSV with two legitimate identical 15 € Uni charges on the same day
      const n26Csv = [
        '"Booking Date","Value Date","Partner Name","Partner Iban",Type,"Payment Reference","Account Name","Amount (EUR)","Original Amount","Original Currency","Exchange Rate"',
        '2026-12-07,2026-12-07,"Universitaet Kassel",DE65520503530002109394,"Direct Debit","Kurs 1",Hauptkonto,-15.00,,,',
        '2026-12-07,2026-12-07,"Universitaet Kassel",DE65520503530002109394,"Direct Debit","Kurs 2",Hauptkonto,-15.00,,,',
      ].join("\n");
      const n26Res = await importBankCsv(db, {
        csvContent: n26Csv,
        accountProvider: "auto",
        monthFilter: "2026-12",
      });
      expect(n26Res.importedRows).toBe(2);
      expect(n26Res.linkedRows).toBe(0);

      const allTx = await db.select().from(transactions);
      const transfers = allTx.filter((t) => t.type === "transfer");
      expect(transfers).toHaveLength(2);
      const uniTxs = allTx.filter((t) => t.merchant === "Universität Kassel");
      expect(uniTxs).toHaveLength(2);
    } finally {
      await close();
    }
  }, 15_000);

  it("parses Trade Republic PDF pages using SALDO delta for refunds, transfers, and savings plans", () => {
    const page1 = [
      "TRADE REPUBLIC BANK GMBH",
      "IBAN DE62100123450193607601",
      "BIC TRBKDEBBXXX",
      "ALEX BEISPIEL",
      "KONTOÜBERSICHT",
      "Cashkonto 500,00 € 600,00 € 550,00 € 550,00 €",
      "DATUM TYP BESCHREIBUNG ZAHLUNGSEINGANG ZAHLUNGSAUSGANG SALDO",
      "01",
      "Dez.",
      "2026",
      "Bonus Saveback cash reward 9,19 € 509,19 €",
      "01",
      "Dez.",
      "2026",
      "Überweisung Incoming transfer from Alex Beispiel",
      "(DE79100110012623294619) 550,00 € 1.059,19 €",
      "02",
      "Dez.",
      "2026",
      "Handel",
      "Savings plan execution IE00BK5BQT80 Vanguard FTSE All-World, quantity: 0.05",
      "9,19 € 1.050,00 €",
      "05",
      "Dez.",
      "2026",
      "Kartentransaktion SP GROUNDIES GMBH 91,58 € 1.141,58 €",
      "06",
      "Dez.",
      "2026",
      "Kartentransaktion REWE-Markt 11,58 € 1.130,00 €",
    ].join("\n");

    const parsed = parseTradeRepublicPdfPages([page1]);
    expect(parsed.ownerName).toBe("ALEX BEISPIEL");
    expect(parsed.entries).toHaveLength(5);

    expect(parsed.entries[0]).toMatchObject({
      direction: "in",
      txType: "income",
      amountCents: 919,
    });
    expect(parsed.entries[1]).toMatchObject({
      direction: "in",
      txType: "transfer",
      amountCents: 55000,
    });
    expect(parsed.entries[2]).toMatchObject({
      direction: "out",
      txType: "investment",
      amountCents: 919,
    });
    expect(parsed.entries[3]).toMatchObject({
      direction: "in",
      txType: "refund",
      amountCents: 9158,
      merchant: "SP GROUNDIES GMBH",
    });
    expect(parsed.entries[4]).toMatchObject({
      direction: "out",
      txType: "expense",
      amountCents: 1158,
      merchant: "REWE-Markt",
    });
  });
});
