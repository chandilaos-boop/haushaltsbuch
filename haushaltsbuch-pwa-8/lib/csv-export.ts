import { Transaction, Category } from "./types";
import { formatDate } from "./helpers";

/**
 * Exportiert Transaktionen als CSV-String
 * Format ist kompatibel mit Excel und anderen Tabellenkalkulationsprogrammen
 */
export function exportTransactionsToCSV(transactions: Transaction[], categories: Category[]): string {
  // CSV Header
  const headers = ["Datum", "Kategorie", "Betrag", "Typ", "Notiz"];
  
  // CSV Rows
  const rows = transactions.map((tx) => {
    const date = formatDate(tx.date);
    const category = categories.find((c) => c.id === tx.categoryId)?.name || "Unbekannt";
    const amount = tx.amount.toString().replace(".", ","); // Europäisches Format
    const type = tx.type === "income" ? "Einnahme" : "Ausgabe";
    const note = tx.note ? `"${tx.note.replace(/"/g, '""')}"` : ""; // Quotes escapen
    
    return [date, category, amount, type, note].join(";");
  });

  // Combine header and rows
  const csv = [headers.join(";"), ...rows].join("\n");
  
  return csv;
}

/**
 * Generiert einen Dateinamen für den CSV-Export
 * Format: Haushaltsbuch_YYYY-MM-DD.csv
 */
export function generateCSVFileName(): string {
  const today = new Date();
  const year = today.getFullYear();
  const month = String(today.getMonth() + 1).padStart(2, "0");
  const day = String(today.getDate()).padStart(2, "0");
  
  return `Haushaltsbuch_${year}-${month}-${day}.csv`;
}
