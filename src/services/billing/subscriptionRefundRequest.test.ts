import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createSubscriptionRefundRequest, cancelSubscriptionRefundRequest, listSubscriptionRefundRequests } from './subscriptionRefundRequest';

// mock refundEligibility
vi.mock('@/lib/billing/refundEligibility', () => ({
  judgeUnused: vi.fn(),
  getRefundWindowEnd: vi.fn(),
  decideRefund: vi.fn()
}));

import { decideRefund, judgeUnused, getRefundWindowEnd } from '@/lib/billing/refundEligibility';

describe('subscriptionRefundRequest', () => {
  let db: any;
  let tx: any;
  let getPaymentMock: any;
  let getReqMock: any;
  
  beforeEach(() => {
    getPaymentMock = vi.fn();
    getReqMock = vi.fn();
    tx = {
      get: vi.fn(async (ref: any) => {
        if (ref.path.startsWith('payments/')) return getPaymentMock();
        if (ref.path.startsWith('SubscriptionRefundRequests/')) return getReqMock();
        return { exists: false };
      }),
      create: vi.fn(),
      update: vi.fn()
    };
    db = {
      collection: vi.fn((col) => ({
        doc: vi.fn((id) => ({ id, path: `${col}/${id}` })),
        where: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        get: vi.fn()
      })),
      runTransaction: vi.fn(async (cb) => cb(tx))
    };
  });

  it('throws 404 if payment not found', async () => {
    getPaymentMock.mockResolvedValue({ exists: false });
    await expect(createSubscriptionRefundRequest(db, 'COMP', 'uid1', 'pay1')).rejects.toEqual({ status: 404, code: 'PAYMENT_NOT_FOUND' });
  });

  it('throws 404 if company code mismatches', async () => {
    getPaymentMock.mockResolvedValue({ exists: true, data: () => ({ company_code: 'OTHER' }) });
    await expect(createSubscriptionRefundRequest(db, 'COMP', 'uid1', 'pay1')).rejects.toEqual({ status: 404, code: 'PAYMENT_NOT_FOUND' });
  });

  it('returns existing request if REQUESTED', async () => {
    getPaymentMock.mockResolvedValue({ exists: true, data: () => ({ company_code: 'COMP' }) });
    getReqMock.mockResolvedValue({ exists: true, data: () => ({ status: 'REQUESTED' }) });
    vi.mocked(judgeUnused).mockResolvedValue({ unused: false, evidence: ['EVI'] });
    const res = await createSubscriptionRefundRequest(db, 'COMP', 'uid1', 'pay1');
    expect(res.alreadyExists).toBe(true);
  });

  it('throws 409 if credit only', async () => {
    getPaymentMock.mockResolvedValue({ exists: true, data: () => ({ company_code: 'COMP', amount: 0, credits_applied: 100 }) });
    getReqMock.mockResolvedValue({ exists: false });
    await expect(createSubscriptionRefundRequest(db, 'COMP', 'uid1', 'pay1')).rejects.toEqual({ status: 409, code: 'NOT_PG_PAYMENT' });
  });

  it('throws 409 if decision is USED', async () => {
    getPaymentMock.mockResolvedValue({ exists: true, data: () => ({ company_code: 'COMP', amount: 100, created_at: new Date() }) });
    getReqMock.mockResolvedValue({ exists: false });
    vi.mocked(judgeUnused).mockResolvedValue({ unused: false, evidence: ['EVI'] });
    vi.mocked(getRefundWindowEnd).mockReturnValue(new Date());
    vi.mocked(decideRefund).mockReturnValue({ rule: 'USED' });
    
    await expect(createSubscriptionRefundRequest(db, 'COMP', 'uid1', 'pay1')).rejects.toEqual({ status: 409, code: 'USED', evidence: ['EVI'] });
  });

  it('creates request if CONSUMER_WITHDRAWAL_7D', async () => {
    getPaymentMock.mockResolvedValue({ exists: true, data: () => ({ company_code: 'COMP', amount: 100, created_at: new Date() }) });
    getReqMock.mockResolvedValue({ exists: false });
    vi.mocked(judgeUnused).mockResolvedValue({ unused: false, evidence: ['EVI'] });
    vi.mocked(getRefundWindowEnd).mockReturnValue(new Date());
    vi.mocked(decideRefund).mockReturnValue({ rule: 'CONSUMER_WITHDRAWAL_7D' });
    
    const res = await createSubscriptionRefundRequest(db, 'COMP', 'uid1', 'pay1');
    expect(res.alreadyExists).toBe(false);
    expect(tx.create).toHaveBeenCalled();
  });
  
  it('cancels request if REQUESTED', async () => {
    getReqMock.mockResolvedValue({ exists: true, data: () => ({ company_code: 'COMP', status: 'REQUESTED' }) });
    const res = await cancelSubscriptionRefundRequest(db, 'COMP', 'uid1', 'pay1');
    expect(res).toBe(true);
    expect(tx.update).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ status: 'CANCELLED' }));
  });

  it('cannot cancel if not REQUESTED', async () => {
    getReqMock.mockResolvedValue({ exists: true, data: () => ({ company_code: 'COMP', status: 'COMPLETED' }) });
    await expect(cancelSubscriptionRefundRequest(db, 'COMP', 'uid1', 'pay1')).rejects.toEqual({ status: 409, code: 'CANNOT_CANCEL' });
  });
});
