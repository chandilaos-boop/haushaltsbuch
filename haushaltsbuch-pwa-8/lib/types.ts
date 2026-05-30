export type TransactionType = 'income' | 'expense';

export type RecurrenceInterval = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly' | 'none';

export interface Recurrence {
  interval: RecurrenceInterval;
  endDate?: string; // ISO date string, optional
}

export interface Category {
  id: string;
  name: string;
  emoji: string;
  color: string; // hex color
  type: TransactionType | 'both';
}

export interface Transaction {
  id: string;
  amount: number; // always positive
  type: TransactionType;
  categoryId: string;
  date: string; // ISO date string (YYYY-MM-DD)
  note?: string;
  recurrence: Recurrence;
  isRecurringInstance?: boolean; // true if auto-generated from a recurring transaction
  parentId?: string; // ID of the original recurring transaction
  createdAt: string; // ISO timestamp
}

export interface AppSettings {
  currency: string; // e.g. 'EUR', 'USD'
  currencySymbol: string; // e.g. '€', '$'
  monthStartDay: number; // 1–28
}

export interface AppData {
  transactions: Transaction[];
  categories: Category[];
  settings: AppSettings;
  lastRecurringCheck: string; // ISO date string
}
