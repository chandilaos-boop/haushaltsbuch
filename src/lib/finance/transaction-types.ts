export const TRANSACTION_TYPE_VALUES = [
  "income",
  "expense",
  "refund",
  "saving",
  "saving_withdrawal",
  "investment",
  "investment_withdrawal",
  "debt_repayment",
  "transfer",
] as const;

export type TransactionType = (typeof TRANSACTION_TYPE_VALUES)[number];

export const TRANSACTION_TYPE_LABELS: Record<TransactionType, string> = {
  expense: "Ausgabe",
  income: "Einnahme",
  refund: "Erstattung",
  saving: "Sparen",
  saving_withdrawal: "Spar-Entnahme",
  investment: "Investition",
  investment_withdrawal: "Depot-Entnahme",
  debt_repayment: "Schuldentilgung",
  transfer: "Transfer",
};

export function isWealthBuildingType(type: string): boolean {
  return (
    type === "saving" ||
    type === "saving_withdrawal" ||
    type === "investment" ||
    type === "investment_withdrawal" ||
    type === "debt_repayment"
  );
}

export function defaultCategoryIdForType(type: TransactionType): string | null {
  switch (type) {
    case "saving":
    case "saving_withdrawal":
      return "cat_sparen";
    case "investment":
    case "investment_withdrawal":
      return "cat_investitionen";
    case "debt_repayment":
      return "cat_schuldentilgung";
    case "transfer":
      return "cat_transfer";
    case "income":
      return "cat_einnahmen_sonstige";
    default:
      return null;
  }
}
