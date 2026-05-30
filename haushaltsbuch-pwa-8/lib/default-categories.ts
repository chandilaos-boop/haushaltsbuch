import { Category } from './types';

export const DEFAULT_CATEGORIES: Category[] = [
  // Ausgaben
  { id: 'cat-food', name: 'Lebensmittel', emoji: '🛒', color: '#F59E0B', type: 'expense' },
  { id: 'cat-restaurant', name: 'Restaurant', emoji: '🍽️', color: '#EF4444', type: 'expense' },
  { id: 'cat-transport', name: 'Transport', emoji: '🚗', color: '#3B82F6', type: 'expense' },
  { id: 'cat-housing', name: 'Wohnen', emoji: '🏠', color: '#8B5CF6', type: 'expense' },
  { id: 'cat-health', name: 'Gesundheit', emoji: '💊', color: '#EC4899', type: 'expense' },
  { id: 'cat-leisure', name: 'Freizeit', emoji: '🎮', color: '#06B6D4', type: 'expense' },
  { id: 'cat-clothing', name: 'Kleidung', emoji: '👕', color: '#F97316', type: 'expense' },
  { id: 'cat-education', name: 'Bildung', emoji: '📚', color: '#6366F1', type: 'expense' },
  { id: 'cat-insurance', name: 'Versicherung', emoji: '🛡️', color: '#64748B', type: 'expense' },
  { id: 'cat-subscriptions', name: 'Abonnements', emoji: '📱', color: '#0EA5E9', type: 'expense' },
  { id: 'cat-other-expense', name: 'Sonstiges', emoji: '💸', color: '#94A3B8', type: 'expense' },
  // Einnahmen
  { id: 'cat-salary', name: 'Gehalt', emoji: '💼', color: '#2E7D32', type: 'income' },
  { id: 'cat-freelance', name: 'Freelance', emoji: '💻', color: '#059669', type: 'income' },
  { id: 'cat-investment', name: 'Investitionen', emoji: '📈', color: '#0D9488', type: 'income' },
  { id: 'cat-gift', name: 'Geschenk', emoji: '🎁', color: '#D97706', type: 'income' },
  { id: 'cat-other-income', name: 'Sonstiges', emoji: '💰', color: '#65A30D', type: 'income' },
];
