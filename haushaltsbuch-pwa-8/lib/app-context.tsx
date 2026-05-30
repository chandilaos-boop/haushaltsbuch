import React, { createContext, useContext, useEffect, useReducer, useCallback } from 'react';
import { AppData, Transaction, Category, AppSettings } from './types';
import { loadData, saveData } from './storage';
import { generateId, todayISO, getNextRecurringDate } from './helpers';

type Action =
  | { type: 'LOAD'; payload: AppData }
  | { type: 'ADD_TRANSACTION'; payload: Transaction }
  | { type: 'UPDATE_TRANSACTION'; payload: Transaction }
  | { type: 'DELETE_TRANSACTION'; payload: string }
  | { type: 'SET_CATEGORIES'; payload: Category[] }
  | { type: 'SET_SETTINGS'; payload: AppSettings };

function reducer(state: AppData, action: Action): AppData {
  switch (action.type) {
    case 'LOAD':
      return action.payload;
    case 'ADD_TRANSACTION':
      return { ...state, transactions: [action.payload, ...state.transactions] };
    case 'UPDATE_TRANSACTION':
      return {
        ...state,
        transactions: state.transactions.map((t) =>
          t.id === action.payload.id ? action.payload : t
        ),
      };
    case 'DELETE_TRANSACTION':
      return {
        ...state,
        transactions: state.transactions.filter((t) => t.id !== action.payload),
      };
    case 'SET_CATEGORIES':
      return { ...state, categories: action.payload };
    case 'SET_SETTINGS':
      return { ...state, settings: action.payload };
    default:
      return state;
  }
}

const initialState: AppData = {
  transactions: [],
  categories: [],
  settings: { currency: 'EUR', currencySymbol: '€', monthStartDay: 1 },
  lastRecurringCheck: todayISO(),
};

interface AppContextValue {
  data: AppData;
  isLoading: boolean;
  addTransaction: (tx: Omit<Transaction, 'id' | 'createdAt'>) => Promise<void>;
  updateTransaction: (tx: Transaction) => Promise<void>;
  deleteTransaction: (id: string) => Promise<void>;
  setCategories: (cats: Category[]) => Promise<void>;
  setSettings: (settings: AppSettings) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [data, dispatch] = useReducer(reducer, initialState);
  const [isLoading, setIsLoading] = React.useState(true);

  // Load data on mount and process recurring transactions
  useEffect(() => {
    (async () => {
      const loaded = await loadData();
      const today = todayISO();

      // Process recurring transactions
      if (loaded.lastRecurringCheck < today) {
        const newTransactions: Transaction[] = [];
        const recurringParents = loaded.transactions.filter(
          (t) => t.recurrence.interval !== 'none' && !t.isRecurringInstance
        );

        for (const parent of recurringParents) {
          let nextDate = getNextRecurringDate(parent.date, parent.recurrence.interval);
          while (nextDate <= today) {
            if (parent.recurrence.endDate && nextDate > parent.recurrence.endDate) break;
            const alreadyExists = loaded.transactions.some(
              (t) => t.parentId === parent.id && t.date === nextDate
            );
            if (!alreadyExists) {
              newTransactions.push({
                ...parent,
                id: generateId(),
                date: nextDate,
                isRecurringInstance: true,
                parentId: parent.id,
                createdAt: new Date().toISOString(),
              });
            }
            nextDate = getNextRecurringDate(nextDate, parent.recurrence.interval);
          }
        }

        if (newTransactions.length > 0) {
          loaded.transactions = [...newTransactions, ...loaded.transactions];
        }
        loaded.lastRecurringCheck = today;
        await saveData(loaded);
      }

      dispatch({ type: 'LOAD', payload: loaded });
      setIsLoading(false);
    })();
  }, []);

  const addTransaction = useCallback(async (tx: Omit<Transaction, 'id' | 'createdAt'>) => {
    const full: Transaction = {
      ...tx,
      id: generateId(),
      createdAt: new Date().toISOString(),
    };
    dispatch({ type: 'ADD_TRANSACTION', payload: full });
    const current = await loadData();
    current.transactions = [full, ...current.transactions];
    await saveData(current);
  }, []);

  const updateTransaction = useCallback(async (tx: Transaction) => {
    dispatch({ type: 'UPDATE_TRANSACTION', payload: tx });
    const current = await loadData();
    current.transactions = current.transactions.map((t) => (t.id === tx.id ? tx : t));
    await saveData(current);
  }, []);

  const deleteTransaction = useCallback(async (id: string) => {
    dispatch({ type: 'DELETE_TRANSACTION', payload: id });
    const current = await loadData();
    current.transactions = current.transactions.filter((t) => t.id !== id);
    await saveData(current);
  }, []);

  const setCategories = useCallback(async (cats: Category[]) => {
    dispatch({ type: 'SET_CATEGORIES', payload: cats });
    const current = await loadData();
    current.categories = cats;
    await saveData(current);
  }, []);

  const setSettings = useCallback(async (settings: AppSettings) => {
    dispatch({ type: 'SET_SETTINGS', payload: settings });
    const current = await loadData();
    current.settings = settings;
    await saveData(current);
  }, []);

  return (
    <AppContext.Provider
      value={{ data, isLoading, addTransaction, updateTransaction, deleteTransaction, setCategories, setSettings }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useAppData() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppData must be used within AppProvider');
  return ctx;
}
