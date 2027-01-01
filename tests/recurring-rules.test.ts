import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { eq } from "drizzle-orm";
import { createDatabase, type AppDatabase } from "@/db/client";
import { merchantRules, transactions } from "@/db/schema";
import { syncDefaultMerchantRules } from "@/lib/finance/sync-default-rules";
import { findMatchingMerchantRule } from "@/lib/finance/merchant-rules";

describe("Fixkosten-Standardregeln (Gemini & Preisänderungen)", () => {
  let db: AppDatabase;
  let close: () => Promise<void>;

  beforeEach(async () => {
    const conn = await createDatabase("pglite://memory");
    db = conn.db;
    close = conn.close;
  });

  afterEach(async () => {
    await close();
  });

  it("synchronisiert Gemini inkl. PayPal-Konto und Preisänderung ab 2027-02, ohne andere Google-Käufe zu treffen", async () => {
    await db.insert(transactions).values([
      {
        id: "tx_google_movie_1",
        occurredAt: new Date("2026-12-16T14:09:20.000Z"),
        amountCents: 999,
        currency: "EUR",
        type: "expense",
        merchant: "Google",
        note: "I, Robot",
        categoryId: "cat_sonstiges",
        accountId: "acc_paypal",
        status: "confirmed",
        isManual: false,
        manualOverrideFields: [],
        isRecurring: false,
        isDemo: false,
      },
      {
        id: "tx_google_one_tx",
        occurredAt: new Date("2026-12-23T15:12:00.000Z"),
        amountCents: 549,
        currency: "EUR",
        type: "expense",
        merchant: "Google",
        note: "Google One 5 TB",
        categoryId: "cat_sonstiges",
        accountId: "acc_paypal",
        status: "confirmed",
        isManual: false,
        manualOverrideFields: [],
        isRecurring: false,
        isDemo: false,
      },
    ]);

    await syncDefaultMerchantRules(db, { applyToExisting: true });

    const allRules = await db.select().from(merchantRules);
    const geminiRule = allRules.find((r) => r.matchPattern === "gemini");
    expect(geminiRule).toMatchObject({
      normalizedMerchant: "Gemini",
      categoryId: "cat_abos",
      accountId: "acc_paypal",
      isRecurring: true,
      recurrenceIntervalValue: 1,
      recurrenceIntervalUnit: "months",
      priceChanges: [{ effectiveFromMonth: "2027-02", amountCents: 2199 }],
    });

    // Generisches "Google" darf NICHT von einer Regel getroffen werden
    expect(findMatchingMerchantRule(allRules, "Google", "I, Robot")).toBeNull();
    expect(
      findMatchingMerchantRule(
        allRules,
        "Google",
        "Red one - Alarmstufe Weihnachten"
      )
    ).toBeNull();

    // Film-Kauf bleibt unverändert unter Sonstiges & einmalig
    const [movieTx] = await db
      .select()
      .from(transactions)
      .where(eq(transactions.id, "tx_google_movie_1"));
    expect(movieTx).toMatchObject({
      merchant: "Google",
      categoryId: "cat_sonstiges",
      isRecurring: false,
    });

    // Google One Buchung wird automatisch Gemini / Abos / monatlich zugeordnet
    const [geminiTx] = await db
      .select()
      .from(transactions)
      .where(eq(transactions.id, "tx_google_one_tx"));
    expect(geminiTx).toMatchObject({
      merchant: "Gemini",
      categoryId: "cat_abos",
      accountId: "acc_paypal",
      isRecurring: true,
      recurrenceIntervalValue: 1,
      recurrenceIntervalUnit: "months",
    });

    // Manuell geänderte Preisänderungen werden beim erneuten Sync nicht überschrieben
    await db
      .update(merchantRules)
      .set({
        priceChanges: [{ effectiveFromMonth: "2027-03", amountCents: 1999 }],
      })
      .where(eq(merchantRules.matchPattern, "gemini"));

    await syncDefaultMerchantRules(db, { applyToExisting: false });
    const [afterResync] = await db
      .select()
      .from(merchantRules)
      .where(eq(merchantRules.matchPattern, "gemini"));
    expect(afterResync.priceChanges).toEqual([
      { effectiveFromMonth: "2027-03", amountCents: 1999 },
    ]);
  });
});
