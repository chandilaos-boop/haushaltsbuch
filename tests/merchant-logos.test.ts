import { describe, expect, it } from "vitest";
import {
  buildMerchantLogoUrl,
  resolveMerchantBrand,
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
    expect(resolveMerchantBrand("Rossmann Filiale")?.domain).toBe("rossmann.de");
    expect(resolveMerchantBrand("dm-drogerie markt")?.domain).toBe("dm.de");
    expect(resolveMerchantBrand("dm 1422")?.domain).toBe("dm.de");
    expect(resolveMerchantBrand("REWE Sagt Danke")?.domain).toBe("rewe.de");
  });

  it("verhindert Fehlzuordnungen bei kurzen Kürzeln und lokalen Händlern", () => {
    expect(resolveMerchantBrand("Nordhessen Arena Kassel")).toBeNull();
    expect(resolveMerchantBrand("EC Kassel Huskies")).toBeNull();
    expect(resolveMerchantBrand("Bäckerei Nordmann")).toBeNull();
    expect(resolveMerchantBrand("Admin Services")).toBeNull();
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
