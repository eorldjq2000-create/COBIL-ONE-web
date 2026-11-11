import type { PoolClient } from 'pg';
import { HttpError } from '@/server/http/errors';
import { getPortOnePayment, cancelPortOnePayment } from '../portone/client';
import { applyPaid, applyFailed, PaymentRow } from './effects';

export type ConfirmResult = {
  status: 'PAID' | 'FAILED' | 'PENDING' | 'PARTIALLY_REFUNDED' | 'REFUNDED';
  reason?: string;
  alreadyProcessed?: boolean;
};

export async function confirmPayment(
  client: PoolClient,
  companyId: string,
  providerPaymentId: string
): Promise<ConfirmResult> {
  const { rows } = await client.query(
    `SELECT id, company_id, subscription_invoice_id, amount_krw::text AS amount_krw,
            expires_at, quote_snapshot, status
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
    amount_krw: row.amount_krw,
    expires_at: new Date(row.expires_at),
    quote_snapshot: quoteSnapshot,
    status: row.status,
  };

  const p = await getPortOnePayment(providerPaymentId);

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

  if (mismatchReason) {
    await cancelPortOnePayment(providerPaymentId, mismatchReason);
    await applyFailed(client, paymentRow, mismatchReason);
    return { status: 'FAILED', reason: mismatchReason };
  }

  await applyPaid(client, paymentRow, p.paidAt!);
  return { status: 'PAID' };
}
