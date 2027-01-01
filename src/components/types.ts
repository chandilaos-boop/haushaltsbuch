import type { MonthlySummary } from "@/lib/finance/summary";
import type {
  ComputedNetWorthRow,
  NetWorthReminderState,
} from "@/lib/finance/net-worth";
import type { TransactionType } from "@/lib/finance/transaction-types";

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
  type: TransactionType;
  merchant: string;
  note: string;
  categoryId: string | null;
  accountId: string | null;
  status: "confirmed" | "needs_review" | "pending_card" | "ignored";
  isManual: boolean;
  manualOverrideFields: string[];
  isRecurring: boolean;
  recurrenceIntervalValue: number | null;
  recurrenceIntervalUnit: "days" | "weeks" | "months" | "years" | null;
  isDemo: boolean;
  sourceCount?: number;
  receiptCount?: number;
}

export interface ReceiptMetaDTO {
  id: string;
  transactionId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  createdAt: string;
}

export interface MerchantRuleDTO {
  id: string;
  matchPattern: string;
  normalizedMerchant: string | null;
  categoryId: string | null;
  accountId: string | null;
  isRecurring: boolean;
  recurrenceIntervalValue: number | null;
  recurrenceIntervalUnit: "days" | "weeks" | "months" | "years" | null;
}

export interface YearlyMonthRow {
  month: string;
  incomeCents: number;
  netExpenseCents: number;
  recurringExpenseCents: number;
  oneTimeExpenseCents: number;
  surplusCents: number;
  savingNetCents: number;
  investmentInCents?: number;
  investmentOutCents?: number;
  investmentNetCents: number;
  debtRepaymentCents: number;
  wealthBuildingCents: number;
  budgetCents: number | null;
  savingsRatePct: number | null;
}

export interface YearlySummaryPayload {
  year: number;
  totals: {
    incomeCents: number;
    netExpenseCents: number;
    recurringExpenseCents: number;
    oneTimeExpenseCents: number;
    surplusCents: number;
    savingNetCents: number;
    investmentInCents?: number;
    investmentOutCents?: number;
    investmentNetCents: number;
    debtRepaymentCents: number;
    wealthBuildingCents: number;
    savingsRatePct: number | null;
  };
  months: YearlyMonthRow[];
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

export type NetWorthSnapshotDTO = ComputedNetWorthRow;

export interface NetWorthPayload {
  snapshots: NetWorthSnapshotDTO[];
  reminder: NetWorthReminderState;
}

export interface DashboardPayload {
  summary: MonthlySummary;
  openRawReviewCount: number;
  latestSync: ImportRunDTO | null;
  recentImportRuns: ImportRunDTO[];
  categories: CategoryDTO[];
  accounts: AccountDTO[];
  netWorthReminder?: NetWorthReminderState;
}
