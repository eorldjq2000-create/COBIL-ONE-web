import { describe, it, expect, vi } from 'vitest';
import { payWithBillingKey } from './portoneBilling';

vi.mock('../fetchWithTimeout', () => ({
  fetchWithTimeout: vi.fn().mockResolvedValue({
    ok: false,
    text: async () => JSON.stringify({ type: 'AlreadyPaidError' }),
    status: 400,
  }),
}));

describe('portoneBilling', () => {
  it('parses AlreadyPaidError', async () => {
    process.env.PORTONE_API_SECRET = 'test';
    const res = await payWithBillingKey('pid', { billingKey: 'bk', orderName: 'o', customerId: 'c', amount: 100 });
    expect(res).toEqual({ ok: false, error: 'ALREADY_PAID' });
  });
});
