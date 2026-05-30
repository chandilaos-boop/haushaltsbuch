import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppData, AppSettings, Category, Transaction } from './types';
import { DEFAULT_CATEGORIES } from './default-categories';

const STORAGE_KEY = 'haushaltsbuch_data';

const DEFAULT_SETTINGS: AppSettings = {
  currency: 'EUR',
  currencySymbol: '€',
  monthStartDay: 1,
};

const DEFAULT_DATA: AppData = {
  transactions: [],
  categories: DEFAULT_CATEGORIES,
  settings: DEFAULT_SETTINGS,
  lastRecurringCheck: new Date().toISOString().split('T')[0],
};

export async function loadData(): Promise<AppData> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_DATA };
    const parsed = JSON.parse(raw) as Partial<AppData>;
    return {
      transactions: parsed.transactions ?? [],
      categories: parsed.categories ?? DEFAULT_CATEGORIES,
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
      lastRecurringCheck: parsed.lastRecurringCheck ?? new Date().toISOString().split('T')[0],
    };
  } catch {
    return { ...DEFAULT_DATA };
  }
}

export async function saveData(data: AppData): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(data));
}

export async function addTransaction(tx: Transaction): Promise<void> {
  const data = await loadData();
  data.transactions = [tx, ...data.transactions];
  await saveData(data);
}

export async function updateTransaction(tx: Transaction): Promise<void> {
  const data = await loadData();
  data.transactions = data.transactions.map((t) => (t.id === tx.id ? tx : t));
  await saveData(data);
}

export async function deleteTransaction(id: string): Promise<void> {
  const data = await loadData();
  data.transactions = data.transactions.filter((t) => t.id !== id);
  await saveData(data);
}

export async function saveCategories(categories: Category[]): Promise<void> {
  const data = await loadData();
  data.categories = categories;
  await saveData(data);
}

export async function saveSettings(settings: AppSettings): Promise<void> {
  const data = await loadData();
  data.settings = settings;
  await saveData(data);
}
