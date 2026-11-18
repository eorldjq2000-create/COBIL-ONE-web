'use client';

import { useCallback, useState } from 'react';
import { useSearchParams, useRouter, usePathname } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useV2Realtime } from '@/hooks/v2/useV2Realtime';
import { useInventoryV2Scope } from './inventory/useInventoryV2Scope';
import { useInventoryV2List } from './inventory/useInventoryV2List';
import { expenseClaimSchema, expenseLineSchema, corporateCardSchema, cardTransactionSchema,
  cardClaimSchema, sumExpenseKrw } from '@/app/[lang]/finance/expenses/expenseV2.schemas';
import { toKstDateString } from '@/lib/kst';
import { v2AuthFetch } from '@/lib/v2/authFetch';

export interface ExpenseItem {
  id: string;
  title: string;
  category: 'FIXED' | 'VARIABLE' | null;
  amount: string | null;
  date: string;
  branch: string | null;
  memo?: string;
  created_at?: unknown;
}

export interface ExpenseDashboardSummary {
  grandTotal: string | null;
  fixedTotal: string | null;
  fixedCount: number | null;
  variableTotal: string | null;
  variableCount: number | null;
}

export function useExpenseDashboard() {
  const { appUser } = useAuth();
  const scope = useInventoryV2Scope();
  const companyId = scope.context.companyId || appUser?.company_code || '';
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const requestedMonth = searchParams?.get('month');
  const filterMonth = requestedMonth && /^\d{4}-(0[1-9]|1[0-2])$/.test(requestedMonth)
    && Number(requestedMonth.slice(0, 4)) > 0 ? requestedMonth : toKstDateString().slice(0, 7);
  const setFilterMonth = useCallback((month: string) => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || Number(month.slice(0, 4)) < 1) return;
    const params = new URLSearchParams(searchParams?.toString());
    params.set('month', month);
    router.push(`${pathname}?${params.toString()}`);
  }, [pathname, router, searchParams]);
  const [branchSelection, setBranchSelection] = useState({ scope: scope.key, value: '전체' });
  const activeBranch = branchSelection.scope === scope.key ? branchSelection.value : '전체';
  const setActiveBranch = (value: string) => setBranchSelection({ scope: scope.key, value });
  const branchValid = activeBranch === '전체' || activeBranch === scope.context.branchId;
  const queriesScope = { ...scope, context: { ...scope.context, enabled: scope.context.enabled && branchValid } };
  const claims = useInventoryV2List('expense-claims', expenseClaimSchema, queriesScope);
  const lines = useInventoryV2List('expense-lines', expenseLineSchema, queriesScope);
  const cards = useInventoryV2List('corporate-cards', corporateCardSchema, queriesScope);
  const transactions = useInventoryV2List('card-transactions', cardTransactionSchema, queriesScope);
  const cardClaims = useInventoryV2List('card-claims', cardClaimSchema, queriesScope);
  const loadExpenses = useCallback(() => Promise.all([claims.refetch(), lines.refetch(), cards.refetch(),
    transactions.refetch(), cardClaims.refetch()]),
  [claims.refetch, lines.refetch, cards.refetch, transactions.refetch, cardClaims.refetch]);
  const realtimeError = useV2Realtime(scope.context.companyId,
    ['expense_claim', 'expense_line', 'corporate_card', 'card_transaction', 'card_claim'], loadExpenses);
  const queries = [claims, lines, cards, transactions, cardClaims];
  const error = scope.error || queries.find(query => query.error)?.error ||
    (!branchValid ? new Error('지점을 선택하세요.') : null);
  const loading = scope.loading || queries.some(query => query.loading);
  const ready = !error && !loading && claims.data !== null && lines.data !== null;
  const expenses: ExpenseItem[] = ready ? claims.data!.filter(claim => claim.expense_date.startsWith(`${filterMonth}-`))
    .map(claim => {
      const amounts = lines.data!.filter(line => line.expense_claim_id === claim.id).map(line => line.amount_krw);
      return { id: claim.id, title: claim.document_no, date: claim.expense_date,
        amount: amounts.length ? sumExpenseKrw(amounts) : null, category: null, branch: null };
    }).sort((left, right) => left.date.localeCompare(right.date)) : [];
  const grandTotal = ready && expenses.every(expense => expense.amount !== null)
    ? sumExpenseKrw(expenses.map(expense => expense.amount!)) : null;
  const handleAddExpense = useCallback(async (payload: {
    expense_date: string;
    amount_krw: string;
    account_id: string;
    dimension_id?: string | null;
    tax_amount_krw?: string;
  }) => {
    const res = await v2AuthFetch('/api/v2/finance/expenses', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-company-id': companyId,
      },
      body: JSON.stringify({
        action: 'SAVE',
        expense_date: payload.expense_date,
        lines: [
          {
            account_id: payload.account_id,
            dimension_id: payload.dimension_id ?? null,
            amount_krw: payload.amount_krw,
            tax_amount_krw: payload.tax_amount_krw || '0',
          },
        ],
      }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to add expense');
    }
    await loadExpenses();
    return res.json().catch(() => ({}));
  }, [companyId, loadExpenses]);

  const handleDeleteExpense = useCallback(async (expenseId: string, rowVersion = 1, reason = '사용자 삭제') => {
    const res = await v2AuthFetch('/api/v2/finance/expenses', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-company-id': companyId,
      },
      body: JSON.stringify({ action: 'CANCEL', expense_id: expenseId, row_version: rowVersion, reason }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to delete expense');
    }
    await loadExpenses();
    return res.json().catch(() => ({}));
  }, [companyId, loadExpenses]);

  return {
    loading, error, realtimeError, filterMonth, setFilterMonth, activeBranch, setActiveBranch, expenses,
    summary: {
      grandTotal,
      fixedTotal: null as string | null,
      fixedCount: null as number | null,
      variableTotal: null as string | null,
      variableCount: null as number | null,
    } as ExpenseDashboardSummary,
    handleAddExpense, handleDeleteExpense, loadExpenses,
    cards: cards.data ?? [], cardClaims: cardClaims.data ?? [],
    transactions: (transactions.data ?? []).filter(transaction =>
      toKstDateString(new Date(transaction.approved_at)).startsWith(`${filterMonth}-`)),
  };
}
