import { describe, expect, it } from 'vitest';
import { collectActuals, collectRequested } from '../calcActuals';
import type { Sources } from '../types';

function sources(): Sources {
  return {
    journals: [], claims: [],
    expenses: [{ id: 'e', claim_id: 'claim', date: '2026-05-01', status: 'APPROVED',
      account_id: '811', dimension_id: null, amount_krw: '100' }],
    cards: [{ id: 'c', date: '2026-05-01', account_id: '811', dimension_id: null,
      amount_krw: '100', original_transaction_id: null }],
  };
}
const sum = (data: Sources) => collectActuals(data).reduce((total, row) => total + BigInt(row.amount_krw), BigInt(0));

describe('budget economic source deduplication', () => {
  it('counts independent expense and card spending', () => {
    expect(sum(sources())).toBe(BigInt(200));
  });
  it('counts only the unmatched card remainder after a partial expense claim', () => {
    const data = sources();
    data.claims = [{ card_id: 'c', expense_line_id: 'e', amount_krw: '60' }];
    expect(sum(data)).toBe(BigInt(140));
    data.claims[0].amount_krw = '100';
    expect(sum(data)).toBe(BigInt(100));
  });
  it('replaces approved expenses with their posted journal', () => {
    const data = sources();
    data.cards = [];
    data.journals = [{ id: 'j', date: '2026-05-03', account_id: '811', dimension_id: null,
      amount_krw: '100', source_type: 'EXPENSE_CLAIM', source_id: 'claim' }];
    expect(sum(data)).toBe(BigInt(100));
    expect(collectActuals(data)).toHaveLength(1);
    data.journals[0].amount_krw = '99';
    expect(() => collectActuals(data)).toThrow();
  });
  it('does not add a pending claim again when its card has already consumed the budget', () => {
    const data = sources();
    data.expenses[0].status = 'SUBMITTED';
    data.claims = [{ card_id: 'c', expense_line_id: 'e', amount_krw: '60' }];
    expect(sum(data)).toBe(BigInt(100));
    expect(collectRequested(data, 'claim')[0].amount_krw).toBe('40');
  });
  it('rejects a posting that matches the amount but changes the budget account or department', () => {
    const data = sources();
    data.cards = [];
    data.journals = [{ id: 'j', date: '2026-05-01', account_id: '812', dimension_id: null,
      amount_krw: '100', source_type: 'expense_claim', source_id: 'claim' }];
    expect(() => collectActuals(data)).toThrow();
    data.journals[0].account_id = '811';
    data.journals[0].dimension_id = 'another-department';
    expect(() => collectActuals(data)).toThrow();
  });
  it('nets signed cancellation rows and rejects excess refunds and duplicate claims', () => {
    const data = sources();
    data.expenses = [];
    data.cards.push({ ...data.cards[0], id: 'refund', amount_krw: '-20', original_transaction_id: 'c' });
    expect(sum(data)).toBe(BigInt(80));
    data.cards[1].amount_krw = '-101';
    expect(() => collectActuals(data)).toThrow();
    const over = sources();
    over.claims = [{ card_id: 'c', expense_line_id: 'e', amount_krw: '101' }];
    expect(() => collectActuals(over)).toThrow();
  });
});
