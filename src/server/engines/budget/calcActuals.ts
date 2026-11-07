import { HttpError } from '../../http/errors';
import { checked, money } from './calc';
import type { AmountRow, Sources } from './types';

const ZERO = BigInt(0);
const approved = (status: string) => status === 'APPROVED' || status === 'PAID';
const key = (type: string, id: string) => `${type}:${id}`;

function mismatch(): never {
  throw new HttpError(409, 'BUDGET_SOURCE_MISMATCH', '예산 집행 원장의 연결과 금액을 확인해 주세요');
}

function coverage(data: Sources) {
  const posted = new Map<string, bigint>();
  const distributions = new Map<string, Map<string, bigint>>();
  const expected = new Map<string, Map<string, bigint>>();
  const add = (target: typeof distributions, source: string, row: AmountRow) => {
    const amounts = target.get(source) ?? new Map<string, bigint>();
    const bucket = `${row.account_id ?? ''}:${row.dimension_id ?? ''}`;
    amounts.set(bucket, (amounts.get(bucket) ?? ZERO) + money(row.amount_krw));
    target.set(source, amounts);
  };
  for (const journal of data.journals) {
    let type = journal.source_type?.trim().toLowerCase();
    if (type === 'expense') type = 'expense_claim';
    if (type === 'card') type = 'card_transaction';
    if (type && journal.source_id) {
      const source = key(type, journal.source_id);
      posted.set(source, (posted.get(source) ?? ZERO) + money(journal.amount_krw));
      add(distributions, source, journal);
    }
  }
  const claimAmounts = new Map<string, bigint>();
  for (const expense of data.expenses) {
    claimAmounts.set(expense.claim_id, (claimAmounts.get(expense.claim_id) ?? ZERO) + money(expense.amount_krw));
    add(expected, key('expense_claim', expense.claim_id), expense);
    add(expected, key('expense_line', expense.id), expense);
  }
  for (const card of data.cards) add(expected, key('card_transaction', card.id), card);
  for (const [source, actual] of distributions) {
    const planned = expected.get(source);
    if (planned && (actual.size !== planned.size ||
      [...actual].some(([bucket, amount]) => planned.get(bucket) !== amount))) mismatch();
  }
  const postedExpenses = new Set<string>(), postedCards = new Set<string>();
  for (const expense of data.expenses) {
    const byClaim = posted.get(key('expense_claim', expense.claim_id));
    const byLine = posted.get(key('expense_line', expense.id));
    if (byClaim !== undefined && byLine !== undefined) mismatch();
    if (byClaim !== undefined && byClaim !== claimAmounts.get(expense.claim_id)) mismatch();
    if (byLine !== undefined && byLine !== money(expense.amount_krw)) mismatch();
    if (byClaim !== undefined || byLine !== undefined) postedExpenses.add(expense.id);
  }
  for (const card of data.cards) {
    const amount = posted.get(key('card_transaction', card.id));
    if (amount !== undefined && amount !== money(card.amount_krw)) mismatch();
    if (amount !== undefined) postedCards.add(card.id);
  }
  return { postedExpenses, postedCards };
}

function prepare(data: Sources) {
  const covered = coverage(data);
  const cards = new Map(data.cards.map(row => [row.id, row]));
  const expenses = new Map(data.expenses.map(row => [row.id, row]));
  const cardClaimed = new Map<string, bigint>(), expenseClaimed = new Map<string, bigint>();
  const refundTotals = new Map<string, bigint>();
  for (const card of data.cards) {
    const amount = money(card.amount_krw);
    if (amount < ZERO) {
      const original = card.original_transaction_id ? cards.get(card.original_transaction_id) : undefined;
      if (!original || money(original.amount_krw) <= ZERO || original.original_transaction_id) mismatch();
      if (card.account_id !== original.account_id || card.dimension_id !== original.dimension_id) mismatch();
      const total = (refundTotals.get(original.id) ?? ZERO) - amount;
      if (total > money(original.amount_krw)) mismatch();
      refundTotals.set(original.id, total);
    } else if (card.original_transaction_id) mismatch();
  }
  for (const claim of data.claims) {
    const card = cards.get(claim.card_id), expense = expenses.get(claim.expense_line_id);
    if (!card || !expense || card.account_id !== expense.account_id || card.dimension_id !== expense.dimension_id) mismatch();
    const amount = money(claim.amount_krw);
    if (amount <= ZERO) mismatch();
    const cardTotal = (cardClaimed.get(card.id) ?? ZERO) + amount;
    const expenseTotal = (expenseClaimed.get(expense.id) ?? ZERO) + amount;
    if (cardTotal > money(card.amount_krw) || expenseTotal > money(expense.amount_krw)) mismatch();
    cardClaimed.set(card.id, cardTotal);
    expenseClaimed.set(expense.id, expenseTotal);
    if (covered.postedCards.has(card.id) && covered.postedExpenses.has(expense.id)) mismatch();
  }
  return { ...covered, cards, expenses, expenseClaimed };
}

export function collectActuals(data: Sources): AmountRow[] {
  const { postedExpenses, postedCards, expenses } = prepare(data);
  const rows: AmountRow[] = [...data.journals];
  for (const expense of data.expenses) {
    if (!approved(expense.status) || postedExpenses.has(expense.id)) continue;
    const cardPosted = data.claims.filter(c => c.expense_line_id === expense.id && postedCards.has(c.card_id))
      .reduce((sum, c) => sum + money(c.amount_krw), ZERO);
    rows.push({ ...expense, amount_krw: checked(money(expense.amount_krw) - cardPosted).toString() });
  }
  for (const card of data.cards) {
    if (postedCards.has(card.id)) continue;
    const recognized = data.claims.filter(c => c.card_id === card.id &&
      (postedExpenses.has(c.expense_line_id) || approved(expenses.get(c.expense_line_id)!.status)))
      .reduce((sum, c) => sum + money(c.amount_krw), ZERO);
    rows.push({ ...card, amount_krw: checked(money(card.amount_krw) - recognized).toString() });
  }
  return rows;
}

export function collectRequested(data: Sources, claimId: string): AmountRow[] {
  const { postedExpenses, expenseClaimed } = prepare(data);
  return data.expenses.filter(e => e.claim_id === claimId).map(expense => ({
    ...expense,
    amount_krw: postedExpenses.has(expense.id) ? '0' :
      checked(money(expense.amount_krw) - (expenseClaimed.get(expense.id) ?? ZERO)).toString(),
  }));
}
