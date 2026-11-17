import type { PoolClient } from 'pg';
import { redeemCoupon } from '@/server/billing/coupons/couponStore';
import type { PaymentRow } from './effects';

// 쿠폰이 없거나 기록 성공(재기록 포함)이면 null, 실패면 실패 사유(에러 코드)
export async function redeemSnapshotCoupon(client: PoolClient, row: PaymentRow): Promise<string | null> {
  const s = row.quote_snapshot;
  if (!s.couponId) {
    return null;
  }
  if (!row.subscription_invoice_id) {
    return 'INVOICE_NOT_FOUND';
  }
  const r = await redeemCoupon(client, {
    couponId: s.couponId,
    invoiceId: row.subscription_invoice_id,
    paymentId: row.id,
    discountKrw: Number(s.discountKrw),
    originalKrw: Number(s.listAmountKrw),
    finalKrw: Number(s.amountKrw),
  });
  return r.ok ? null : r.error;
}

// 추가 좌석·부가 옵션 entitlement 개통. 둘 다 없으면 쿼리 0번
export async function applyPaidEntitlements(
  client: PoolClient,
  row: PaymentRow,
  subscriptionId: string
): Promise<void> {
  const s = row.quote_snapshot;
  if (!s.endsOn) {
    return;
  }

  if (typeof s.extraSeats === 'number' && s.extraSeats >= 1 && s.planVersionId) {
    const planRes = await client.query(
      `SELECT (features->>'maxStaff')::int AS max_staff FROM app.plan_version WHERE id = $1 AND company_id = $2`,
      [s.planVersionId, row.company_id]
    );
    const maxStaff = planRes.rows[0]?.max_staff;
    if (maxStaff !== null && maxStaff !== undefined) {
      const limitValue = Number(maxStaff) + Number(s.extraSeats);
      await client.query(
        `INSERT INTO app.entitlement (id, company_id, subscription_id, feature_code, limit_value, valid_from, valid_to)
         VALUES (app.uuidv7(), $1, $2, $3, $4, clock_timestamp(), (($5::date + 1)::timestamp at time zone 'Asia/Seoul'))`,
        [row.company_id, subscriptionId, 'maxStaff', limitValue, s.endsOn]
      );
    }
  }

  if (s.addons) {
    for (const key of ['addon_hometax', 'addon_bank'] as const) {
      const val = s.addons[key];
      if (typeof val === 'number' && val >= 1) {
        await client.query(
          `INSERT INTO app.entitlement (id, company_id, subscription_id, feature_code, limit_value, valid_from, valid_to)
           VALUES (app.uuidv7(), $1, $2, $3, $4, clock_timestamp(), (($5::date + 1)::timestamp at time zone 'Asia/Seoul'))`,
          [row.company_id, subscriptionId, key, val, s.endsOn]
        );
      }
    }
  }
}
