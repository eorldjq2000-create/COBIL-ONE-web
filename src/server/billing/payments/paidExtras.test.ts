import { describe, it, expect, vi } from 'vitest';
import type { PaymentRow } from './effects';
import { redeemSnapshotCoupon, applyPaidEntitlements } from './paidExtras';

describe('paidExtras unit tests', () => {
  it('couponId 가 없으면 redeemSnapshotCoupon 은 null, 쿼리 0번', async () => {
    const query = vi.fn();
    const client = { query } as any;
    const row: PaymentRow = {
      id: 'pay-1',
      company_id: 'comp-1',
      subscription_invoice_id: 'inv-1',
      kind: 'SUBSCRIPTION',
      amount_krw: '90000',
      expires_at: new Date(),
      quote_snapshot: {},
      status: 'PENDING',
    };
    const result = await redeemSnapshotCoupon(client, row);
    expect(result).toBeNull();
    expect(query).not.toHaveBeenCalled();
  });

  it('couponId 가 있으면 coupon_redeem 을 listAmountKrw·discountKrw·amountKrw 와 payment id 로 부른다', async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [{ r: { ok: true, redemption_id: 'red-1', status: 'ACTIVE' } }],
    });
    const client = { query } as any;
    const row: PaymentRow = {
      id: 'pay-1',
      company_id: 'comp-1',
      subscription_invoice_id: 'inv-1',
      kind: 'SUBSCRIPTION',
      amount_krw: '90000',
      expires_at: new Date(),
      quote_snapshot: {
        couponId: 'coup-1',
        listAmountKrw: '100000',
        discountKrw: '10000',
        amountKrw: '90000',
      },
      status: 'PENDING',
    };
    const result = await redeemSnapshotCoupon(client, row);
    expect(result).toBeNull();
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0][1]).toEqual(['coup-1', 'inv-1', 'pay-1', '10000', '100000', '90000']);
  });

  it('coupon_redeem 이 ok:false 면 그 error 코드를 돌려준다', async () => {
    const query = vi.fn().mockResolvedValue({
      rows: [{ r: { ok: false, error: 'COUPON_MAX_REDEMPTIONS_REACHED' } }],
    });
    const client = { query } as any;
    const row: PaymentRow = {
      id: 'pay-1',
      company_id: 'comp-1',
      subscription_invoice_id: 'inv-1',
      kind: 'SUBSCRIPTION',
      amount_krw: '90000',
      expires_at: new Date(),
      quote_snapshot: {
        couponId: 'coup-1',
        listAmountKrw: '100000',
        discountKrw: '10000',
        amountKrw: '90000',
      },
      status: 'PENDING',
    };
    const result = await redeemSnapshotCoupon(client, row);
    expect(result).toBe('COUPON_MAX_REDEMPTIONS_REACHED');
  });

  it('extraSeats·addons 가 없으면 applyPaidEntitlements 는 쿼리 0번', async () => {
    const query = vi.fn();
    const client = { query } as any;
    const row: PaymentRow = {
      id: 'pay-1',
      company_id: 'comp-1',
      subscription_invoice_id: 'inv-1',
      kind: 'SUBSCRIPTION',
      amount_krw: '90000',
      expires_at: new Date(),
      quote_snapshot: {
        endsOn: '2026-12-31',
      },
      status: 'PENDING',
    };
    await applyPaidEntitlements(client, row, 'sub-1');
    expect(query).not.toHaveBeenCalled();
  });
});
