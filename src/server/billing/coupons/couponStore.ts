import type { PoolClient, Client } from 'pg';
import type { Coupon } from '../../../lib/billing/coupons/types';
import { calculateCouponDiscount } from '../../../lib/billing/coupons/couponCalculator';

export type Db = PoolClient | Client;

export interface PlatformCouponRow {
  id: string;
  code: string;
  discount_type: 'FIXED_AMOUNT' | 'PERCENTAGE';
  discount_amount_krw: number;
  discount_rate: number;
  applies: 'FIRST' | 'RECURRING';
  modules: string[];
  max_uses: number | null;
  current_uses: number;
  per_company_limit: number;
  valid_from: string;
  valid_to: string;
  status: 'ACTIVE' | 'DISABLED';
}

export type LookupCouponResult =
  | {
      ok: true;
      coupon: PlatformCouponRow;
      companyActiveRedemptions: number;
      isFirstPayment: boolean;
    }
  | {
      ok: false;
      error: string;
    };

export type RedeemCouponResult =
  | {
      ok: true;
      alreadyRedeemed: boolean;
      redemptionId: string;
      status: string;
    }
  | {
      ok: false;
      error: string;
    };

export type RestoreCouponResult =
  | {
      ok: true;
      restored: number;
    }
  | {
      ok: false;
      error: string;
    };

export async function lookupCoupon(db: Db, code: string): Promise<LookupCouponResult> {
  const res = await db.query('SELECT app.coupon_lookup($1::text) AS r', [code]);
  const r = res.rows[0]?.r;
  if (!r || r.ok === false) {
    return { ok: false, error: r?.error ?? 'COUPON_NOT_FOUND' };
  }
  const c = r.coupon;
  const coupon: PlatformCouponRow = {
    ...c,
    discount_rate: Number(c.discount_rate),
    discount_amount_krw: Number(c.discount_amount_krw),
    current_uses: Number(c.current_uses),
    per_company_limit: Number(c.per_company_limit),
    max_uses: c.max_uses != null ? Number(c.max_uses) : null,
  };
  return {
    ok: true,
    coupon,
    companyActiveRedemptions: Number(r.company_active_redemptions),
    isFirstPayment: Boolean(r.is_first_payment),
  };
}

export function toCalculatorCoupon(row: PlatformCouponRow): Coupon {
  return {
    code: row.code,
    type: row.discount_type === 'FIXED_AMOUNT' ? 'AMOUNT' : 'PERCENT',
    value: row.discount_type === 'FIXED_AMOUNT' ? row.discount_amount_krw : row.discount_rate,
    applies: row.applies,
    modules: row.modules,
    max_redemptions: row.max_uses ?? 0,
    redemption_count: row.current_uses,
    per_company_limit: row.per_company_limit,
    starts_at: row.valid_from,
    ends_at: row.valid_to,
    active: row.status === 'ACTIVE',
  };
}

export async function evaluateCoupon(
  db: Db,
  input: {
    code: string;
    baseAmount: number;
    selectedModules?: Record<string, boolean>;
    modulePrices?: Record<string, number>;
    activeModules?: Record<string, unknown>;
    now?: Date;
  }
) {
  const lookedUp = await lookupCoupon(db, input.code);
  if (!lookedUp.ok) {
    return {
      valid: false,
      errorCode: lookedUp.error,
      discountAmount: 0,
      finalAmount: input.baseAmount,
    };
  }
  const calc = calculateCouponDiscount({
    ...input,
    coupon: toCalculatorCoupon(lookedUp.coupon),
    companyRedemptionCount: lookedUp.companyActiveRedemptions,
    isFirstPayment: lookedUp.isFirstPayment,
  });
  return {
    valid: calc.valid,
    errorCode: calc.errorCode,
    discountAmount: calc.discountAmount,
    finalAmount: calc.finalAmount,
    couponId: lookedUp.coupon.id,
  };
}

export async function redeemCoupon(
  db: Db,
  a: {
    couponId: string;
    invoiceId: string;
    paymentId: string | null;
    discountKrw: number;
    originalKrw: number;
    finalKrw: number;
  }
): Promise<RedeemCouponResult> {
  if (
    !Number.isSafeInteger(a.discountKrw) ||
    !Number.isSafeInteger(a.originalKrw) ||
    !Number.isSafeInteger(a.finalKrw)
  ) {
    return { ok: false, error: 'COUPON_AMOUNT_INVALID' };
  }
  const res = await db.query(
    'SELECT app.coupon_redeem($1::uuid, $2::uuid, $3::uuid, $4::bigint, $5::bigint, $6::bigint) AS r',
    [a.couponId, a.invoiceId, a.paymentId, String(a.discountKrw), String(a.originalKrw), String(a.finalKrw)]
  );
  const r = res.rows[0]?.r;
  if (!r || r.ok === false) {
    return { ok: false, error: r?.error ?? 'UNKNOWN_ERROR' };
  }
  return {
    ok: true,
    alreadyRedeemed: Boolean(r.already_redeemed),
    redemptionId: r.redemption_id,
    status: r.status,
  };
}

export async function restoreCoupon(db: Db, invoiceId: string): Promise<RestoreCouponResult> {
  const res = await db.query('SELECT app.coupon_restore($1::uuid) AS r', [invoiceId]);
  const r = res.rows[0]?.r;
  if (!r || r.ok === false) {
    return { ok: false, error: r?.error ?? 'UNKNOWN_ERROR' };
  }
  return { ok: true, restored: Number(r.restored) };
}
