import { describe, expect, it } from "vitest";
import {
  buildMerchantLogoUrl,
  resolveMerchantBrand,
  resolveTransactionBrand,
} from "@/lib/merchants/logos";
import {
  formatBerlinDateGroupLabel,
  getBerlinDateKey,
} from "@/lib/finance/timezone";

describe("Händler-Logo-Zuordnung", () => {
  it("erkennt bekannte Marken inkl. Beispielen aus dem Alltag", () => {
    expect(resolveMerchantBrand("IKEA Kassel")?.domain).toBe("ikea.com");
    expect(resolveMerchantBrand("IKEA")?.bgColor).toBe("#0058a3");
    expect(resolveMerchantBrand("Bauhaus")?.domain).toBe("bauhaus.info");
    expect(resolveMerchantBrand("Apple")?.domain).toBe("apple.com");
    expect(resolveMerchantBrand("EDEKA Markt 123")?.domain).toBe("edeka.de");
    expect(resolveMerchantBrand("Nahkauf Kassel")?.domain).toBe("edeka.de");
    expect(resolveMerchantBrand("Nah-Kauf Berszinsk")?.domain).toBe("edeka.de");
    expect(resolveMerchantBrand("Rossmann Filiale")?.domain).toBe("rossmann.de");
    expect(resolveMerchantBrand("dm-drogerie markt")?.domain).toBe("dm.de");
    expect(resolveMerchantBrand("dm 1422")?.domain).toBe("dm.de");
    expect(resolveMerchantBrand("REWE Sagt Danke")?.domain).toBe("rewe.de");
    expect(resolveMerchantBrand("PayPal")?.customIcon).toBe("paypal");
    expect(resolveMerchantBrand("PP.1234.PP")?.customIcon).toBe("paypal");
    expect(resolveMerchantBrand("Qick")?.customIcon).toBe("qick");
    expect(resolveMerchantBrand("KVG Kassel")?.domain).toBe("kvg.de");
    expect(resolveMerchantBrand("Ulenspiegel")?.customIcon).toBe("ulenspiegel");
    expect(resolveMerchantBrand("SOLO")?.customIcon).toBe("solo");
    expect(resolveMerchantBrand("Asia Loop Kassel")?.customIcon).toBe("asia-loop");
    expect(resolveMerchantBrand("FATMA BAVLI")?.customIcon).toBe("crunchy-kebab");
    expect(resolveMerchantBrand("Crunchy Kebab")?.customIcon).toBe("crunchy-kebab");
    expect(resolveMerchantBrand("Cursor")?.customIcon).toBe("cursor");
    expect(resolveMerchantBrand("Grokbot")?.customIcon).toBe("grokbot");
    expect(resolveMerchantBrand("Claude")?.customIcon).toBe("claude");
    expect(resolveMerchantBrand("Gemini")?.customIcon).toBe("gemini");
    expect(resolveMerchantBrand("Google One")?.customIcon).toBe("gemini");
    expect(resolveMerchantBrand("Google AI Pro")?.customIcon).toBe("gemini");
    expect(resolveMerchantBrand("Google")?.domain).toBe("google.com");
    expect(resolveMerchantBrand("YouTube Premium")?.customIcon).toBe("youtube");
    expect(resolveMerchantBrand("Amazon Prime")?.customIcon).toBe("amazon-prime");
    expect(resolveMerchantBrand("DartsOn")?.customIcon).toBe("dartson");
    expect(resolveMerchantBrand("Dart App")?.customIcon).toBe("dartson");
    expect(resolveMerchantBrand("Haftpflicht")?.customIcon).toBe("huk24");
    expect(resolveMerchantBrand("Hausrat")?.customIcon).toBe("huk24");
    expect(resolveMerchantBrand("KFZ-Haftpflicht")?.customIcon).toBe("wgv");
    expect(resolveMerchantBrand("Mitgliedschaft HPhV")?.customIcon).toBe("hphv");
    expect(resolveMerchantBrand("Stadtbibliothek")?.customIcon).toBe("stadt-kassel");
    expect(resolveMerchantBrand("KfW Studienkredit")?.customIcon).toBe("kfw");
    expect(resolveMerchantBrand("Studierendenwerk Darlehen")?.customIcon).toBe("studierendenwerk-kassel");
    expect(resolveMerchantBrand("Hochschulsport")?.domain).toBe("uni-kassel.de");
    expect(resolveMerchantBrand("GoodNotes")?.domain).toBe("goodnotes.com");
    expect(resolveMerchantBrand("Classroomscreen")?.domain).toBe("classroomscreen.com");
    expect(resolveMerchantBrand("Posteo")?.domain).toBe("posteo.de");
    expect(resolveMerchantBrand("BahnCard 25")?.domain).toBe("bahn.de");
    expect(resolveMerchantBrand("hepster Fahrradschutzbrief")?.domain).toBe("hepster.com");
    expect(resolveMerchantBrand("MOINsure GmbH")?.domain).toBe("hepster.com");
    expect(resolveMerchantBrand("ACE")?.domain).toBe("ace.de");
    expect(resolveMerchantBrand("Land Hessen")?.customIcon).toBe("land-hessen");
    expect(resolveMerchantBrand("EC Kassel Huskies")?.customIcon).toBe("kassel-huskies");
    expect(resolveMerchantBrand("Nordhessen Arena Kassel")?.customIcon).toBe("kassel-huskies");
    expect(resolveMerchantBrand("freenet Mobilfunk")?.domain).toBe("freenet.de");
    expect(resolveMerchantBrand("Sparplan ETF")?.domain).toBe("traderepublic.com");
    expect(resolveMerchantBrand("Wellhub")?.domain).toBe("wellhub.com");
    expect(resolveMerchantBrand("Universität Kassel")?.domain).toBe("uni-kassel.de");
    expect(resolveMerchantBrand("Netlify")?.domain).toBe("netlify.com");
    expect(resolveMerchantBrand("Wispr Flow")?.domain).toBe("wisprflow.ai");
  });

  it("zeigt bei Zinsen auf dem Trade-Republic-Konto immer das Trade-Republic-Logo", () => {
    const merchant = "Du hast Zinsen erhalten";
    const categoryId = "cat_kapitalertraege";
    expect(
      resolveTransactionBrand({ merchant, categoryId, accountId: "acc_trade_republic" })?.domain
    ).toBe("traderepublic.com");
    expect(
      resolveTransactionBrand({ merchant: "Trade Republic Zinsen", categoryId })?.domain
    ).toBe("traderepublic.com");
    expect(
      resolveTransactionBrand({ merchant, categoryId, accountId: "acc_n26" })
    ).toBeNull();
  });

  it("verhindert Fehlzuordnungen bei kurzen Kürzeln und lokalen Händlern", () => {
    expect(resolveMerchantBrand("Bäckerei Nordmann")).toBeNull();
    expect(resolveMerchantBrand("Admin Services")).toBeNull();
    expect(resolveMerchantBrand("Competence Center Berlin")).toBeNull();
    expect(resolveMerchantBrand("E-Center Kassel")?.brand).toBe("EDEKA");
    expect(
      resolveMerchantBrand(
        "Du hast 2.000,00 € von Hessisches Competence Center fur Neue Verwaltungssteuerun"
      )?.brand
    ).toBe("Land Hessen");
    expect(resolveMerchantBrand("Completed: Jan-Hendrik Pfleging")).toBeNull();
  });

  it("erkennt explizite Domains im Händlernamen, ignoriert aber Zahlungsdienstleister-Domains", () => {
    expect(resolveMerchantBrand("abo.faz.de")?.domain).toBe("faz.de");
    expect(resolveMerchantBrand("shop.heise.de")?.domain).toBe("heise.de");
    expect(resolveMerchantBrand("sumup.com")).toBeNull();
    expect(buildMerchantLogoUrl("ikea.com")).toBe(
      "/api/merchant-logo?domain=ikea.com"
    );
  });
});

describe("Datums-Gruppierung in Europe/Berlin", () => {
  it("formatiert Heute, Gestern und ältere Tage korrekt", () => {
    const now = new Date("2026-12-29T10:00:00+01:00");
    expect(getBerlinDateKey(now)).toBe("2026-12-29");
    expect(formatBerlinDateGroupLabel("2026-12-29", now)).toBe("Heute");
    expect(formatBerlinDateGroupLabel("2026-12-28", now)).toBe("Gestern");
    expect(formatBerlinDateGroupLabel("2026-12-26", now)).toBe("26.12.2026");
  });
});
