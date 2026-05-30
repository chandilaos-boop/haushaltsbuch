import { Transaction, Category } from "./types";

/**
 * Sucht Transaktionen nach Suchbegriff
 * Durchsucht: Kategoriename, Notiz, Betrag
 */
export function searchTransactions(
  transactions: Transaction[],
  categories: Category[],
  query: string
): Transaction[] {
  if (!query.trim()) {
    return transactions;
  }

  const lowerQuery = query.toLowerCase().trim();

  return transactions.filter((tx) => {
    // Kategoriename durchsuchen
    const category = categories.find((c) => c.id === tx.categoryId);
    const categoryName = category?.name.toLowerCase() || "";
    if (categoryName.includes(lowerQuery)) {
      return true;
    }

    // Notiz durchsuchen
    const note = (tx.note || "").toLowerCase();
    if (note.includes(lowerQuery)) {
      return true;
    }

    // Betrag durchsuchen (exakte Übereinstimmung oder Teilstring)
    const amountStr = tx.amount.toString();
    if (amountStr.includes(lowerQuery)) {
      return true;
    }

    // Datum durchsuchen (YYYY-MM-DD oder DD.MM.YYYY)
    if (tx.date.includes(lowerQuery)) {
      return true;
    }

    return false;
  });
}

/**
 * Normalisiert Suchbegriff und gibt Suchvorschläge zurück
 */
export function getSearchSuggestions(
  transactions: Transaction[],
  categories: Category[]
): string[] {
  const suggestions = new Set<string>();

  // Kategorienamen hinzufügen
  categories.forEach((cat) => {
    suggestions.add(cat.name);
  });

  // Notizen hinzufügen (nur nicht-leere)
  transactions.forEach((tx) => {
    if (tx.note && tx.note.trim()) {
      suggestions.add(tx.note);
    }
  });

  return Array.from(suggestions).sort();
}
