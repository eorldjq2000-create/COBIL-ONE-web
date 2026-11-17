import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import { getPortOnePayment, cancelPortOnePayment, PortOnePayment } from '../portone/client';
import { applyPaid, applyFailed, PaymentRow } from './effects';
import { redeemSnapshotCoupon } from './paidExtras';
import { PENDING_FINAL_GRACE_HOURS } from './schemas';

export type ConfirmResult = {
  status: 'PAID' | 'FAILED' | 'PENDING' | 'PARTIALLY_REFUNDED' | 'REFUNDED';
  reason?: string;
  alreadyProcessed?: boolean;
};

async function lookupOrNull(id: string): Promise<PortOnePayment | null> {
  try {
    return await getPortOnePayment(id);
  } catch (err: unknown) {
    if (err instanceof HttpError && err.code === 'PORTONE_PAYMENT_NOT_FOUND') {
      return null;
    }
    throw err;
  }
}

export async function confirmPayment(
  client: PoolClient,
  companyId: string,
  providerPaymentId: string
): Promise<ConfirmResult> {
  const { rows } = await client.query(
    `SELECT id, company_id, subscription_invoice_id, amount_krw::text AS amount_krw,
            kind, expires_at, quote_snapshot, status, failure_reason
     FROM app.payment
     WHERE company_id = $1 AND provider = 'PORTONE' AND provider_payment_id = $2
     FOR UPDATE`,
    [companyId, providerPaymentId]
  );

  if (rows.length === 0) {
    throw new HttpError(404, 'PAYMENT_NOT_FOUND', '결제 건을 찾을 수 없습니다');
  }

  const row = rows[0];
  if (row.status !== 'PENDING') {
    // ponytail: EXPIRED_UNPAID 는 대사 창(7일) 동안 매일 재조회된다. 건수가 많아지면 last_checked_at 열로 줄인다.
    if (row.status === 'FAILED' && (row.failure_reason === 'EXPIRED_UNPAID' || row.failure_reason === 'SUPERSEDED')) {
      const p = await lookupOrNull(providerPaymentId);
      if (p?.status === 'PAID') {
        await cancelPortOnePayment(providerPaymentId, 'LATE_PAYMENT_AFTER_FAILURE');
        return { status: 'FAILED', reason: 'LATE_PAYMENT_CANCELLED', alreadyProcessed: true };
      }
      return { status: 'FAILED', alreadyProcessed: true };
    }
    return { status: row.status, alreadyProcessed: true };
  }

  const quoteSnapshot =
    typeof row.quote_snapshot === 'string'
      ? JSON.parse(row.quote_snapshot)
      : row.quote_snapshot;

  const paymentRow: PaymentRow = {
    id: row.id,
    company_id: row.company_id,
    subscription_invoice_id: row.subscription_invoice_id,
    kind: row.kind,
    amount_krw: row.amount_krw,
    expires_at: new Date(row.expires_at),
    quote_snapshot: quoteSnapshot,
    status: row.status,
  };

  const p = await lookupOrNull(providerPaymentId);

  if (p === null || (p.status !== 'PAID' && p.status !== 'FAILED' && p.status !== 'CANCELLED')) {
    if (Date.now() > paymentRow.expires_at.getTime() + PENDING_FINAL_GRACE_HOURS * 3600_000) {
      await applyFailed(client, paymentRow, 'EXPIRED_UNPAID');
      return { status: 'FAILED', reason: 'EXPIRED_UNPAID' };
    }
    return { status: 'PENDING' };
  }

  if (p.status === 'FAILED' || p.status === 'CANCELLED') {
    const reason = 'PORTONE_' + p.status;
    await applyFailed(client, paymentRow, reason);
    return { status: 'FAILED', reason };
  }

  if (p.status !== 'PAID') {
    return { status: 'PENDING' };
  }

  let mismatchReason: string | null = null;
  if (p.storeId !== process.env.NEXT_PUBLIC_PORTONE_STORE_ID) {
    mismatchReason = 'STORE_MISMATCH';
  } else if (p.currency !== 'KRW') {
    mismatchReason = 'CURRENCY_MISMATCH';
  } else if (
    p.amountTotal === null ||
    !Number.isSafeInteger(p.amountTotal) ||
    BigInt(p.amountTotal) !== BigInt(paymentRow.amount_krw)
  ) {
    mismatchReason = 'AMOUNT_MISMATCH';
  } else if (
    p.paidAt === null ||
    Number.isNaN(Date.parse(p.paidAt)) ||
    new Date(p.paidAt) > paymentRow.expires_at
  ) {
    mismatchReason = 'EXPIRED';
  }

  if (!mismatchReason && paymentRow.kind === 'SUBSCRIPTION') mismatchReason = await redeemSnapshotCoupon(client, paymentRow);

  if (mismatchReason) {
    await cancelPortOnePayment(providerPaymentId, mismatchReason);
    await applyFailed(client, paymentRow, mismatchReason);
    return { status: 'FAILED', reason: mismatchReason };
  }

  await applyPaid(client, paymentRow, p.paidAt!);
  return { status: 'PAID' };
}
