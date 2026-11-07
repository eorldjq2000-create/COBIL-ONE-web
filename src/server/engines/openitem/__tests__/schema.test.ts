import { describe, expect, it } from 'vitest';
import { runSchema } from '../schema';

const debit = '10000000-0000-4000-8000-000000000001';
const credit = '10000000-0000-4000-8000-000000000002';

describe('openitem request boundaries', () => {
  it.each(['', ' ', 'abc', '1.1', '1e3', '0', '-1', '9223372036854775808']) (
    'returns validation failure without throwing for amount %j', amount => {
      const body = { allocations: [{ debit_journal_line_id: debit,
        credit_journal_line_id: credit, amount_krw: amount }] };
      expect(() => runSchema.safeParse(body)).not.toThrow();
      expect(runSchema.safeParse(body).success).toBe(false);
    },
  );

  it.each([{}, null, { journal_entry_ids: [] }, { journal_entry_ids: [debit, debit.toUpperCase()] },
    { journal_entry_ids: [debit], allocated_on: '2026-02-30' }])('rejects invalid request %j', body => {
    expect(runSchema.safeParse(body).success).toBe(false);
  });
});
