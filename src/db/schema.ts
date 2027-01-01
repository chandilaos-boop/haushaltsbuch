import {
  pgTable,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
  index,
} from "drizzle-orm/pg-core";

export const accounts = pgTable("accounts", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  provider: text("provider").notNull(), // n26 | comdirect | trade_republic | paypal | cash | other
  ibanLast4: text("iban_last4"),
  currency: text("currency").notNull().default("EUR"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const categories = pgTable("categories", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  kind: text("kind").notNull(), // expense | income | saving | investment | debt_repayment | transfer
  color: text("color").notNull().default("#64748b"),
  isBudgetRelevant: boolean("is_budget_relevant").notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const importRuns = pgTable(
  "import_runs",
  {
    id: text("id").primaryKey(),
    sourceType: text("source_type").notNull(), // markdown_watcher | iphone_webhook | csv_import | manual_upload
    status: text("status").notNull(), // running | success | partial | failed
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    totalEntries: integer("total_entries").notNull().default(0),
    newEntries: integer("new_entries").notNull().default(0),
    createdTransactions: integer("created_transactions").notNull().default(0),
    reviewEntries: integer("review_entries").notNull().default(0),
    ignoredEntries: integer("ignored_entries").notNull().default(0),
    errorCount: integer("error_count").notNull().default(0),
    errorMessage: text("error_message"),
    checkpoint: jsonb("checkpoint").$type<Record<string, unknown> | null>(),
  },
  (table) => [index("import_runs_started_at_idx").on(table.startedAt)]
);

export const rawNotifications = pgTable(
  "raw_notifications",
  {
    id: text("id").primaryKey(),
    entryKey: text("entry_key").notNull(),
    contentHash: text("content_hash").notNull(),
    occurrenceRank: integer("occurrence_rank").notNull().default(1),
    sourceApp: text("source_app").notNull().default(""),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull(),
    title: text("title").notNull().default(""),
    rawText: text("raw_text").notNull(),
    importRunId: text("import_run_id").references(() => importRuns.id, {
      onDelete: "set null",
    }),
    parserStatus: text("parser_status").notNull().default("pending"), // pending | parsed | needs_review | ignored | error
    parserReason: text("parser_reason"),
    parsedPayload: jsonb("parsed_payload").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("raw_notifications_entry_key_uidx").on(table.entryKey),
    index("raw_notifications_received_at_idx").on(table.receivedAt),
    index("raw_notifications_parser_status_idx").on(table.parserStatus),
  ]
);

export const transactions = pgTable(
  "transactions",
  {
    id: text("id").primaryKey(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    amountCents: integer("amount_cents").notNull(), // always positive integer cents
    currency: text("currency").notNull().default("EUR"),
    type: text("type").notNull(), // income | expense | refund | saving | saving_withdrawal | investment | investment_withdrawal | debt_repayment | transfer
    merchant: text("merchant").notNull(),
    note: text("note").notNull().default(""),
    categoryId: text("category_id").references(() => categories.id, {
      onDelete: "set null",
    }),
    accountId: text("account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    status: text("status").notNull().default("confirmed"), // confirmed | needs_review | pending_card | ignored
    isManual: boolean("is_manual").notNull().default(false),
    manualOverrideFields: jsonb("manual_override_fields")
      .$type<string[]>()
      .notNull()
      .default([]),
    isRecurring: boolean("is_recurring").notNull().default(false),
    recurrenceIntervalValue: integer("recurrence_interval_value"),
    recurrenceIntervalUnit: text("recurrence_interval_unit"), // days | weeks | months | years
    isDemo: boolean("is_demo").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("transactions_occurred_at_idx").on(table.occurredAt),
    index("transactions_status_idx").on(table.status),
    index("transactions_type_idx").on(table.type),
  ]
);

export const transactionSources = pgTable(
  "transaction_sources",
  {
    id: text("id").primaryKey(),
    transactionId: text("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    rawNotificationId: text("raw_notification_id")
      .notNull()
      .references(() => rawNotifications.id, { onDelete: "cascade" }),
    relation: text("relation").notNull().default("primary"), // primary | linked_paypal_debit | linked_settlement | duplicate_provider
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("transaction_sources_tx_raw_uidx").on(
      table.transactionId,
      table.rawNotificationId
    ),
    index("transaction_sources_raw_idx").on(table.rawNotificationId),
  ]
);

export const budgets = pgTable(
  "budgets",
  {
    id: text("id").primaryKey(),
    month: text("month").notNull(), // YYYY-MM (Europe/Berlin)
    amountCents: integer("amount_cents").notNull(),
    currency: text("currency").notNull().default("EUR"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [uniqueIndex("budgets_month_uidx").on(table.month)]
);

export const merchantRules = pgTable(
  "merchant_rules",
  {
    id: text("id").primaryKey(),
    matchPattern: text("match_pattern").notNull(),
    normalizedMerchant: text("normalized_merchant"),
    categoryId: text("category_id").references(() => categories.id, {
      onDelete: "set null",
    }),
    accountId: text("account_id").references(() => accounts.id, {
      onDelete: "set null",
    }),
    isRecurring: boolean("is_recurring").notNull().default(false),
    recurrenceIntervalValue: integer("recurrence_interval_value"),
    recurrenceIntervalUnit: text("recurrence_interval_unit"), // days | weeks | months | years
    activeUntilMonth: text("active_until_month"), // optional YYYY-MM (inclusive end month, keeps history intact)
    priceChanges: jsonb("price_changes")
      .$type<Array<{ effectiveFromMonth: string; amountCents: number }>>()
      .notNull()
      .default([]),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [uniqueIndex("merchant_rules_pattern_uidx").on(table.matchPattern)]
);

export const transactionReceipts = pgTable(
  "transaction_receipts",
  {
    id: text("id").primaryKey(),
    transactionId: text("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    fileName: text("file_name").notNull().default("beleg.jpg"),
    mimeType: text("mime_type").notNull().default("image/jpeg"),
    sizeBytes: integer("size_bytes").notNull().default(0),
    imageData: text("image_data").notNull(), // base64 encoded image
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("transaction_receipts_tx_idx").on(table.transactionId)]
);

export const netWorthSnapshots = pgTable(
  "net_worth_snapshots",
  {
    id: text("id").primaryKey(),
    month: text("month").notNull(), // YYYY-MM
    recordedAt: text("recorded_at").notNull(), // YYYY-MM-DD (Stichtag zum Monatsende)
    depotCents: integer("depot_cents").notNull().default(0),
    realEstateSavingsCents: integer("real_estate_savings_cents")
      .notNull()
      .default(0),
    cashN26Cents: integer("cash_n26_cents").notNull().default(0),
    cashComdirectCents: integer("cash_comdirect_cents").notNull().default(0),
    cashPaypalCents: integer("cash_paypal_cents").notNull().default(0),
    cashPhysicalCents: integer("cash_physical_cents").notNull().default(0),
    cashTradeRepublicCents: integer("cash_trade_republic_cents")
      .notNull()
      .default(0),
    cashOtherCents: integer("cash_other_cents").notNull().default(0),
    debtKfwCents: integer("debt_kfw_cents").notNull().default(0),
    debtStudierendenwerkCents: integer("debt_studierendenwerk_cents")
      .notNull()
      .default(0),
    debtBafoegCents: integer("debt_bafoeg_cents").notNull().default(0),
    debtOtherCents: integer("debt_other_cents").notNull().default(0),
    depositsCents: integer("deposits_cents"), // null = nicht erfasst
    debtRepaymentCents: integer("debt_repayment_cents"),
    inflationRateBp: integer("inflation_rate_bp"),
    avgMonthlyExpensesCents: integer("avg_monthly_expenses_cents"),
    note: text("note").notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [uniqueIndex("net_worth_snapshots_month_uidx").on(table.month)]
);

export type Account = typeof accounts.$inferSelect;
export type Category = typeof categories.$inferSelect;
export type ImportRun = typeof importRuns.$inferSelect;
export type RawNotification = typeof rawNotifications.$inferSelect;
export type Transaction = typeof transactions.$inferSelect;
export type TransactionSource = typeof transactionSources.$inferSelect;
export type TransactionReceipt = typeof transactionReceipts.$inferSelect;
export type Budget = typeof budgets.$inferSelect;
export type MerchantRule = typeof merchantRules.$inferSelect;
export type NetWorthSnapshot = typeof netWorthSnapshots.$inferSelect;
