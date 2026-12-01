import { Expense, ExpenseCategory, EXPENSE_CATEGORIES, Settlement } from '../types/travel';

export const round2 = (n: number) => Math.round(n * 100) / 100;

export function parseRepayment(text: string, maximum: number): number | null {
  if (!/^\d+(?:[.,]\d{1,2})?$/.test(text.trim())) return null;
  const cents = Math.round(Number(text.trim().replace(',', '.')) * 100);
  return Number.isSafeInteger(cents) && cents > 0 && cents <= Math.round(maximum * 100) ? cents / 100 : null;
}

export const expenseCategory = (e: Expense): ExpenseCategory =>
  EXPENSE_CATEGORIES.some((c) => c.id === e.category) ? (e.category as ExpenseCategory) : 'Altro';

export interface Balance {
  total: number;
  paidByMe: number;
  paidByPartner: number;
  /** > 0: il partner deve a me; < 0: io devo al partner; 0: pari */
  net: number;
}

// Saldo_A = Σ spese pagate da A − Σ spese totali / 2, corretto dai conguagli già registrati.
export const computeBalance = (
  expenses: Expense[],
  settlements: Settlement[],
  userId: string
): Balance => {
  const cents = (items: { amount: number }[]) => items.reduce((sum, item) => sum + Math.round(Number(item.amount) * 100), 0);
  const total = cents(expenses);
  const paidByMe = cents(expenses.filter(e => e.paid_by === userId));
  const sentByMe = cents(settlements.filter(s => s.from_user_id === userId));
  const receivedByMe = cents(settlements.filter(s => s.to_user_id === userId));

  let net = Math.round(paidByMe - total / 2 + sentByMe - receivedByMe) / 100;
  if (Math.abs(net) < 0.005) net = 0;
  return { total: total / 100, paidByMe: paidByMe / 100, paidByPartner: (total - paidByMe) / 100, net };
};

export interface CategoryTotal {
  category: ExpenseCategory;
  emoji: string;
  color: string;
  total: number;
  pct: number;
}

export const categoryTotals = (expenses: Expense[]): CategoryTotal[] => {
  const sums: { [k: string]: number } = {};
  expenses.forEach((e) => {
    const c = expenseCategory(e);
    sums[c] = (sums[c] || 0) + Number(e.amount);
  });
  const grand = Object.values(sums).reduce((a, b) => a + b, 0);
  return EXPENSE_CATEGORIES.filter((c) => sums[c.id] > 0).map((c) => ({
    category: c.id,
    emoji: c.emoji,
    color: c.color,
    total: round2(sums[c.id]),
    pct: grand > 0 ? (sums[c.id] / grand) * 100 : 0,
  }));
};
