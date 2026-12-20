import type { MonthlySummary } from "@/lib/finance/summary";

export interface CategoryDTO {
  id: string;
  name: string;
  kind: string;
  color: string;
  isBudgetRelevant: boolean;
  sortOrder: number;
}

export interface AccountDTO {
  id: string;
  name: string;
  provider: string;
  currency: string;
}

export interface TransactionDTO {
  id: string;
  occurredAt: string;
  amountCents: number;
  currency: string;
  type: "income" | "expense" | "refund" | "transfer";
  merchant: string;
  note: string;
  categoryId: string | null;
  accountId: string | null;
  status: "confirmed" | "needs_review" | "pending_card" | "ignored";
  isManual: boolean;
  manualOverrideFields: string[];
  isDemo: boolean;
  sourceCount?: number;
}

export interface ImportRunDTO {
  id: string;
  sourceType: string;
  status: string;
  startedAt: string;
  finishedAt: string | null;
  totalEntries: number;
  newEntries: number;
  createdTransactions: number;
  reviewEntries: number;
  ignoredEntries: number;
  errorCount: number;
  errorMessage: string | null;
}

export interface RawNotificationDTO {
  id: string;
  sourceApp: string;
  receivedAt: string;
  title: string;
  rawText: string;
  parserStatus: string;
  parserReason: string | null;
  parsedPayload: {
    suggestedAmountCents?: number;
    suggestedCurrency?: string;
    suggestedMerchant?: string;
    accountId?: string;
  } | null;
}

export interface DashboardPayload {
  summary: MonthlySummary;
  openRawReviewCount: number;
  latestSync: ImportRunDTO | null;
  recentImportRuns: ImportRunDTO[];
  categories: CategoryDTO[];
  accounts: AccountDTO[];
}
