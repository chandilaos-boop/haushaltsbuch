import { extractAllAmounts } from "@/lib/finance/money";

export type ProviderKind =
  | "n26"
  | "comdirect"
  | "trade_republic"
  | "paypal"
  | "other";

export type ParsedOutcome =
  | {
      status: "ignored";
      reason: string;
      provider: ProviderKind;
    }
  | {
      status: "needs_review";
      reason: string;
      provider: ProviderKind;
      accountId: string;
      suggestedAmountCents?: number;
      suggestedCurrency?: string;
      suggestedMerchant?: string;
    }
  | {
      status: "parsed";
      provider: ProviderKind;
      accountId: string;
      amountCents: number;
      currency: string;
      type: "income" | "expense" | "refund" | "transfer";
      txStatus: "confirmed" | "pending_card";
      merchant: string;
      categoryId: string;
      isPaypalBankDebit: boolean;
      confidence: "high" | "medium";
      reason?: string;
    };

export interface NotificationParseInput {
  sourceApp: string;
  title: string;
  rawText: string;
  parseWarning?: string;
}

const NOISE_PATTERNS: Array<{ re: RegExp; reason: string }> = [
  {
    re: /\b(photo\s*tan|tan[-\s]?nummer|bestätigungscode|sicherheitscode|einmalcode|2fa|freigabe\s*bestätigen|login[-\s]?versuch|anmeldeversuch|anmeldung\s*bestätigen|verifizierungscode|aktivitätsdetails|konto\s+zu\s+schützen|tippe\s+hier,?\s+um\s+zu\s+bestätigen)\b/i,
    reason: "Sicherheits- oder Anmeldemeldung",
  },
  {
    re: /\b(werbung|angebot|rabattcode|gewinnspiel|freunde\s+einladen|cashback[-\s]?aktion|newsletter|neue\s+funktionen|update\s+verfügbar|monatsbericht\s+bereit|kontoauszug\s+im\s+postfach|investieren\s+birgt\s+risiken|schenke\s+aktien|kapitalverlust\s+möglich|investiere\s+in\s+deine\s+lieblingsunternehmen|neuen\s+ezb[-\s]?zinssatz)\b/i,
    reason: "Werbung oder Informationsmeldung",
  },
];

const PENDING_CARD_RE =
  /\b(vormerkung|vorgemerkt|kartenreservierung|reserviert|autorisierung|authori[sz]ed|pending)\b/i;

const REFUND_RE =
  /\b(erstattung|rückerstattung|rückzahlung|rückbuchung|refund|zurückerstattet|gutschrift\s+von\s+paypal)\b/i;

const INCOME_RE =
  /\b(gehalt|lohn|bezüge|eingang|eingegangen|geld\s+erhalten|du\s+hast(?:\s+.*)?\s+erhalten|überweisung\s+erhalten|zahlung\s+erhalten|dividende|zinsen|gutschrift|auszahlung\s+erhalten|received)\b/i;

const EXPENSE_RE =
  /\b(bezahlt|ausgegeben|kartenzahlung|kartenverfügung|deine\s+zahlung|zahlung\s+über|zahlung\s+an|zahlung\s+bei|zahlung\s+war\s+erfolgreich|abbuchung|lastschrift|abgebucht|gesendet|überwiesen|ausgabe|kauf|einkauf|belastung|abhebung|bargeld|angefragt|sent|paid|spent)\b/i;

const INTERNAL_TRANSFER_RE =
  /\b(umbuchung|übertrag|eigene[sn]?\s+konto|tagesgeld|verrechnungskonto|einzahlung\s+auf\s+trade\s+republic|auszahlung\s+von\s+trade\s+republic|paypal[-\s]?aufladung|guthaben\s+aufgeladen|sparplan\s+ausgeführt|space\s+verschoben)\b/i;

const PAYPAL_DEBIT_MENTION_RE = /\bpaypal\b/i;

export function detectProvider(sourceApp: string, combinedText: string): ProviderKind {
  const hay = `${sourceApp} ${combinedText}`.toLowerCase();
  if (hay.includes("n26")) return "n26";
  if (hay.includes("comdirect")) return "comdirect";
  if (hay.includes("trade republic") || hay.includes("traderepublic")) {
    return "trade_republic";
  }
  if (hay.includes("paypal")) return "paypal";
  return "other";
}

export function providerToAccountId(provider: ProviderKind): string {
  switch (provider) {
    case "n26":
      return "acc_n26";
    case "comdirect":
      return "acc_comdirect";
    case "trade_republic":
      return "acc_trade_republic";
    case "paypal":
      return "acc_paypal";
    default:
      return "acc_other";
  }
}

export function suggestCategoryId(
  merchant: string,
  text: string,
  type: "income" | "expense" | "refund" | "transfer"
): string {
  if (type === "transfer") return "cat_transfer";
  const hay = `${merchant} ${text}`.toLowerCase();

  if (type === "income") {
    if (/\b(gehalt|lohn|bezüge|landesamt|arbeitgeber|besoldung)\b/i.test(hay)) {
      return "cat_gehalt";
    }
    return "cat_einnahmen_sonstige";
  }

  if (
    /\b(rewe|edeka|aldi|lidl|penny|netto|kaufland|dm|rossmann|alnatura|denn'?s|bäcker|backwerk|tegut|hit)\b/i.test(
      hay
    )
  ) {
    return "cat_lebensmittel";
  }
  if (
    /\b(miete|strom|gas|stadtwerke|vattenfall|versicherung|haftpflicht|krankenversicherung|rundfunk|gez)\b/i.test(
      hay
    )
  ) {
    return "cat_wohnen";
  }
  if (
    /\b(restaurant|caf[eé]|starbucks|mcdonald|burger|pizza|döner|lieferando|wolt|uber\s*eats|bar|bistro|essen)\b/i.test(
      hay
    )
  ) {
    return "cat_restaurant";
  }
  if (
    /\b(db\s*bahn|deutsche\s*bahn|bvg|hvv|mvg|uber|bolt|shell|aral|total|esso|tankstelle|parkhaus|flixbus|tier|lime)\b/i.test(
      hay
    )
  ) {
    return "cat_mobilitaet";
  }
  if (
    /\b(apotheke|arzt|zahnarzt|fitness|mcfit|fitx|urban\s*sports|gym|decathlon|sport)\b/i.test(
      hay
    )
  ) {
    return "cat_gesundheit";
  }
  if (
    /\b(telekom|vodafone|o2|fraenk|congstar|spotify|netflix|apple\.com|icloud|openai|claude|anthropic|disney|prime)\b/i.test(
      hay
    )
  ) {
    return "cat_abos";
  }
  if (/\b(etf|sparplan|msci|depot|aktie|tagesgeld)\b/i.test(hay)) {
    return "cat_sparen";
  }
  if (/\b(amazon|ikea|zalando|mediamarkt|saturn|kino|eventim|steam|thalia)\b/i.test(hay)) {
    return "cat_freizeit";
  }

  return "cat_sonstiges";
}

function cleanMerchant(raw: string): string {
  return raw
    .replace(/^PAYPAL\s*\*/i, "PayPal: ")
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—:,.]+|[\s\-–—:,.]+$/g, "")
    .slice(0, 80);
}

function extractMerchant(
  provider: ProviderKind,
  title: string,
  body: string
): string {
  // Common German phrasing: "... bei <Merchant>", "... an <Merchant>", "... von <Merchant>"
  const patterns = [
    /\b(?:bei|at)\s+([A-Za-zÄÖÜäöüß0-9&*.'\/\- ]{2,50}?)(?:\s+(?:war|wurde|ist|bezahlt|ausgegeben|abgebucht|vorgemerkt|reserviert|mit|am|für)\b|[.,;!?](?:\s|$)|$)/i,
    /\b(?:an|to)\s+([A-Za-zÄÖÜäöüß0-9&*.'\/\- ]{2,50}?)(?:\s+(?:war|wurde|ist|gesendet|bezahlt|überwiesen|für)\b|[.,;!?](?:\s|$)|$)/i,
    /\b(?:von|from)\s+([A-Za-zÄÖÜäöüß0-9&*.'\/\- ]{2,50}?)(?:\s+(?:war|wurde|ist|erhalten|eingegangen|erstattet|zurückerhalten)\b|[.,;!?](?:\s|$)|$)/i,
  ];

  // Check title and body individually first so a title like "Ihr Einkauf bei Google"
  // doesn't bleed into the first word of the body.
  const searchSegments = [title.trim(), body.trim()].filter(Boolean);
  if (searchSegments.length === 2) {
    searchSegments.push(`${title.trim()} ${body.trim()}`);
  }

  for (const segment of searchSegments) {
    for (const re of patterns) {
      const m = re.exec(segment);
      if (m?.[1]) {
        const candidate = cleanMerchant(m[1]);
        if (candidate.length >= 2 && !/^(deinem|ihrem|dein|ihr|der|die|das)\b/i.test(candidate)) {
          return candidate;
        }
      }
    }
  }

  // comdirect card push phrasing: "<Merchant> hat 20,50 EUR am 21.12.2026 um 18:53 angefragt."
  const merchantBeforeHat =
    /^([A-Za-zÄÖÜäöüß0-9&*.'\/\- ]{2,60}?)\s+hat\s+[+-]?\s*\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?\s*(?:€|\$|£|EUR|USD|GBP|CHF)\b/i.exec(
      body.trim()
    );
  if (merchantBeforeHat?.[1]) {
    const candidate = cleanMerchant(merchantBeforeHat[1]);
    if (candidate.length >= 2 && !/^(du|sie|er|es|ihr|man|dein|ihr|der|die|das)\b/i.test(candidate)) {
      return candidate;
    }
  }

  // Provider-specific fallbacks
  const cleanedTitle = title
    ? cleanMerchant(
        title.replace(
          /[+-]?\s*\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?\s*(?:€|\$|£|EURO|EUR|USD|GBP|CHF)(?:\s*(?:€|\$|£|EURO|EUR|USD|GBP|CHF))?/gi,
          ""
        )
      )
    : "";

  const isGenericStatusTitle =
    /^(n26|comdirect|trade republic|paypal|kartenzahlung|zahlung|benachrichtigung|du hast(?: geld)? erhalten|sie haben(?: geld)? erhalten|geld erhalten|zahlung erhalten|zahlung gesendet)$/i.test(
      cleanedTitle
    );

  // PayPal "Du hast erhalten 36,36 € EUR | Hiltrud Pfleging: \"Ikea\"" -> merchant/sender is in body
  if (isGenericStatusTitle && body.trim()) {
    const cleanedBodyCandidate = cleanMerchant(body);
    if (cleanedBodyCandidate.length >= 2) return cleanedBodyCandidate;
  }

  if (cleanedTitle.length >= 2 && !isGenericStatusTitle) {
    return cleanedTitle;
  }

  if (provider !== "other") {
    return `${provider.toUpperCase().replace("_", " ")} Buchung`;
  }
  return "Unbekannter Händler";
}

function stripBulletPrefix(rawText: string): string {
  // Remove leading "- **19.12.2026, 22:03** (App):" so date numbers aren't confused with text
  return rawText
    .replace(/^[-*]\s+\*\*[^*]+\*\*\s*\([^)]*\)\s*:\s*/i, "")
    .replace(/^\d{1,2}\.\d{1,2}\.\d{4}(?:[,\s]+\d{1,2}:\d{2}(?::\d{2})?)?;[^;]*;/i, "")
    .trim();
}

function stripTitleFromBody(title: string, body: string): string {
  const trimmedTitle = title.trim();
  const trimmedBody = body.trim();
  if (!trimmedTitle || !trimmedBody) return trimmedBody;

  if (trimmedBody.startsWith(trimmedTitle)) {
    const rest = trimmedBody.slice(trimmedTitle.length);
    const cleanedRest = rest.replace(/^\s*(?:\||—|–|-|\n)\s*/, "").trim();
    if (rest === "" || cleanedRest !== rest.trim()) {
      return cleanedRest;
    }
  }
  return trimmedBody;
}

export function parseNotification(input: NotificationParseInput): ParsedOutcome {
  const strippedRaw = stripBulletPrefix(input.rawText);
  const cleanedBody = stripTitleFromBody(input.title, strippedRaw);
  const combined = `${input.title} ${cleanedBody}`.trim();
  const provider = detectProvider(input.sourceApp, input.rawText);
  const accountId = providerToAccountId(provider);

  if (input.parseWarning) {
    return {
      status: "needs_review",
      reason: input.parseWarning,
      provider,
      accountId,
    };
  }

  if (!combined) {
    return {
      status: "needs_review",
      reason: "Leere oder unvollständige Mitteilung (kein Titel/Text enthalten)",
      provider,
      accountId,
    };
  }

  // 1. Filter out marketing & security messages
  for (const noise of NOISE_PATTERNS) {
    if (noise.re.test(combined)) {
      return {
        status: "ignored",
        reason: noise.reason,
        provider,
      };
    }
  }

  // 2. Extract monetary amounts strictly (never guess!)
  const amounts = extractAllAmounts(combined);
  if (amounts.length === 0) {
    return {
      status: "needs_review",
      reason: "Kein eindeutiger Betrag mit Währung erkannt",
      provider,
      accountId,
      suggestedMerchant: extractMerchant(provider, input.title, cleanedBody),
    };
  }

  // Check if multiple distinct amounts appear (e.g. "12,50 € bezahlt, Kontostand 1.240,00 €" vs ambiguous)
  const uniqueKeys = new Set(amounts.map((a) => `${a.amountCents}:${a.currency}`));
  let primaryAmount = amounts[0];
  if (uniqueKeys.size > 1) {
    // Allow second amount ONLY if clearly a balance mention ("Kontostand", "Guthaben", "Saldo")
    const hasBalanceKeyword = /\b(kontostand|saldo|verfügbar|restguthaben|neues\s+guthaben)\b/i.test(
      combined
    );
    if (!hasBalanceKeyword) {
      return {
        status: "needs_review",
        reason: `Mehrere unterschiedliche Beträge erkannt (${amounts.map((a) => a.rawMatch).join(", ")}) – bitte manuell prüfen`,
        provider,
        accountId,
        suggestedAmountCents: primaryAmount.amountCents,
        suggestedCurrency: primaryAmount.currency,
        suggestedMerchant: extractMerchant(provider, input.title, cleanedBody),
      };
    }
  }

  // 3. Determine transaction type & status
  const isPendingCard = PENDING_CARD_RE.test(combined);
  const isRefund = REFUND_RE.test(combined);
  const isInternalTransfer = INTERNAL_TRANSFER_RE.test(combined);
  const isPaypalBankDebit =
    provider !== "paypal" &&
    PAYPAL_DEBIT_MENTION_RE.test(combined) &&
    !isRefund &&
    !isInternalTransfer;

  let type: "income" | "expense" | "refund" | "transfer" | null = null;

  if (isInternalTransfer) {
    type = "transfer";
  } else if (isRefund) {
    type = "refund";
  } else if (primaryAmount.sign === -1) {
    type = "expense";
  } else if (primaryAmount.sign === 1) {
    type = "income";
  } else if (EXPENSE_RE.test(combined) && !INCOME_RE.test(combined)) {
    type = "expense";
  } else if (INCOME_RE.test(combined) && !EXPENSE_RE.test(combined)) {
    type = "income";
  } else if (isPendingCard) {
    type = "expense";
  }

  // Cross-account transfer heuristic: e.g. comdirect notification mentioning "Trade Republic" or "N26"
  if (type && type !== "transfer") {
    const otherOwnBanks = (["n26", "comdirect", "trade republic"] as const).filter(
      (b) => b.replace(" ", "_") !== provider
    );
    const mentionsOtherOwnBank = otherOwnBanks.some((b) =>
      combined.toLowerCase().includes(b)
    );
    if (
      mentionsOtherOwnBank &&
      /\b(überweisung|einzahlung|auszahlung|umbuchung|übertrag|gesendet|erhalten)\b/i.test(
        combined
      )
    ) {
      type = "transfer";
    }
  }

  const merchant = extractMerchant(provider, input.title, cleanedBody);

  if (!type) {
    return {
      status: "needs_review",
      reason: "Richtung (Einnahme/Ausgabe/Transfer) nicht eindeutig erkennbar",
      provider,
      accountId,
      suggestedAmountCents: primaryAmount.amountCents,
      suggestedCurrency: primaryAmount.currency,
      suggestedMerchant: merchant,
    };
  }

  const categoryId = suggestCategoryId(merchant, combined, type);

  return {
    status: "parsed",
    provider,
    accountId,
    amountCents: primaryAmount.amountCents,
    currency: primaryAmount.currency,
    type,
    txStatus: isPendingCard ? "pending_card" : "confirmed",
    merchant,
    categoryId,
    isPaypalBankDebit,
    confidence: input.sourceApp ? "high" : "medium",
  };
}
