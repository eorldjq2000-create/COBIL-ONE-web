import { describe, expect, it, vi } from 'vitest';
import { recordPurchaseJournal, buildPurchasePaymentJournal } from './purchaseJournal';

describe('purchaseJournal branch_uid (BR-D4)', () => {
  it('recordPurchaseJournal — branchUid 전달 시 branch_uid 기록', () => {
    const tx = { set: vi.fn() };
    const ref = { id: 'JE-101' };

    recordPurchaseJournal(ref, tx as any, {
      uid: 'user-1',
      poId: 'PO-202',
      inboundId: 'INB-303',
      total: 10000,
      status: 'POSTED',
      supplierId: 'SUPP-99',
      branchUid: 'B1',
    });

    expect(tx.set).toHaveBeenCalledTimes(1);
    const data = tx.set.mock.calls[0][1];
    expect(data.branch_uid).toBe('B1');
    expect(data.type).toBe('MANUAL');
    expect(data.source).toBe('PURCHASE');
    expect(data.total_amount).toBe(10000);
  });

  it('recordPurchaseJournal — branchUid 없으면 branch_uid 필드 없음', () => {
    const tx = { set: vi.fn() };
    const ref = { id: 'JE-102' };

    recordPurchaseJournal(ref, tx as any, {
      uid: 'user-2',
      poId: 'PO-203',
      inboundId: 'INB-304',
      total: 5000,
      status: 'DRAFT',
    });

    expect(tx.set).toHaveBeenCalledTimes(1);
    const data = tx.set.mock.calls[0][1];
    expect(data.branch_uid).toBeUndefined();
  });

  it('buildPurchasePaymentJournal — branchUid 전달 시 branch_uid 기록', () => {
    const data = buildPurchasePaymentJournal({
      uid: 'user-1',
      poId: 'PO-202',
      total: 10000,
      status: 'POSTED',
      branchUid: 'B2',
    });

    expect(data.branch_uid).toBe('B2');
    expect(data.source).toBe('PURCHASE_PAYMENT');
  });
});
