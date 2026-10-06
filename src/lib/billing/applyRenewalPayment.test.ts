import { describe, it, expect, vi } from 'vitest';
import { applyRenewalPayment } from './applyRenewalPayment';
import { createStrictTx } from './testing/strictTx';

describe('applyRenewalPayment', () => {
  it('updates company and user correctly', async () => {
    const db: any = { 
      collection: () => ({ 
        doc: () => ({
          collection: () => ({ doc: () => ({}) })
        }) 
      }) 
    };
    const mockGet = vi.fn();
    const mockUpdate = vi.fn();
    const mockSet = vi.fn();
    const underlyingTx = { get: mockGet, update: mockUpdate, set: mockSet };
    const tx = createStrictTx(underlyingTx);

    const now = new Date('2026-10-06T15:00:00Z');
    const paymentId = 'pay123';
    
    mockGet.mockResolvedValueOnce({ exists: false }); // processedDoc
    mockGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        subscription_end_date: new Date('2026-10-10T15:00:00Z'),
        activeModules: { core: { status: 'ACTIVE' } }
      })
    }); // companyDoc

    const res = await applyRenewalPayment({
      db, tx, paymentId, pendingData: { company_code: 'c1', uid: 'u1', amount: 10000, selectedModules: { core: true } },
      now
    });

    expect(res.success).toBe(true);
    expect(mockUpdate).toHaveBeenCalledTimes(2);
    expect(mockSet).toHaveBeenCalledTimes(2);

    // company update
    expect(mockUpdate.mock.calls[0][1].subscriptionStatus).toBe('ACTIVE');
    expect(mockUpdate.mock.calls[0][1].subscription_end_date.toISOString()).toContain('2026-11');
    
    // payment record
    expect(mockSet.mock.calls[1][1].charge_kind).toBe('RENEWAL');
  });

  it('throws Already processed', async () => {
    const db: any = { 
      collection: () => ({ 
        doc: () => ({
          collection: () => ({ doc: () => ({}) })
        }) 
      }) 
    };
    const mockGet = vi.fn();
    const underlyingTx = { get: mockGet };
    const tx = createStrictTx(underlyingTx);
    const now = new Date();
    mockGet.mockResolvedValueOnce({ exists: true }); // processedDoc

    await expect(applyRenewalPayment({
      db, tx, paymentId: 'pay123', pendingData: {}, now
    })).rejects.toThrow('Already processed');
  });
});
