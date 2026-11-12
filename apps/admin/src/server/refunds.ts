import type { PoolClient } from 'pg';
import { getAdminPool, OperatorError, type OperatorSession } from './operatorAuth';
import {
  assertPortOneConfigured,
  cancelPortOnePaymentResult,
  type PortOneCancelResult,
} from '../../../../src/server/billing/portone/client';

export type RefundResult = {
  status: 200 | 202;
  data: {
    refundId: string;
    status: 'COMPLETED' | 'PG_REQUESTED';
  };
};

export async function requestRefund(
  session: OperatorSession,
  paymentId: string,
  reason: string
): Promise<RefundResult> {
  try {
    assertPortOneConfigured();
  } catch (e: any) {
    if (e?.code === 'PORTONE_NOT_CONFIGURED') {
      throw new OperatorError(503, 'PORTONE_NOT_CONFIGURED');
    }
    throw e;
  }
  let client: PoolClient | undefined;
  let beginResult: { refundId: string; providerPaymentId: string; companyId: string };

  try {
    client = await getAdminPool().connect();
    await client.query('BEGIN');
    const res = await client.query<{ data: { refundId: string; providerPaymentId: string; companyId: string } }>(
      'SELECT app.operator_refund_begin($1::uuid, $2::uuid, $3::text) AS data',
      [session.operatorId ?? null, paymentId, reason]
    );
    await client.query('COMMIT');
    beginResult = res.rows[0]?.data;
    if (!beginResult?.refundId || !beginResult?.providerPaymentId) {
      throw new OperatorError(503, 'INTERNAL');
    }
  } catch (error: any) {
    await client?.query('ROLLBACK').catch(() => {});
    if (error?.code === '23505') {
      throw new OperatorError(409, 'REFUND_IN_PROGRESS');
    }
    const msg = error?.message;
    if (msg === 'OPERATOR_INACTIVE') throw new OperatorError(403, 'OPERATOR_INACTIVE');
    if (msg === 'PAYMENT_NOT_FOUND') throw new OperatorError(404, 'PAYMENT_NOT_FOUND');
    if (msg === 'REFUND_IN_PROGRESS') throw new OperatorError(409, 'REFUND_IN_PROGRESS');
    if (msg === 'PAYMENT_NOT_REFUNDABLE') throw new OperatorError(409, 'PAYMENT_NOT_REFUNDABLE');
    if (msg === 'TOKEN_NOTHING_TO_REFUND') throw new OperatorError(409, 'TOKEN_NOTHING_TO_REFUND');
    if (msg === 'TOKEN_REFUND_WINDOW_CLOSED') throw new OperatorError(409, 'TOKEN_REFUND_WINDOW_CLOSED');
    if (msg === 'TOKEN_PARTIAL_REFUND_UNSUPPORTED') throw new OperatorError(409, 'TOKEN_PARTIAL_REFUND_UNSUPPORTED');
    if (msg === 'INVALID_REQUEST') throw new OperatorError(400, 'INVALID_REQUEST');
    if (msg === 'AUDIT_UNAVAILABLE') throw new OperatorError(503, 'AUDIT_UNAVAILABLE');
    if (error instanceof OperatorError) throw error;
    throw new OperatorError(503, 'INTERNAL');
  } finally {
    client?.release();
  }

  const cancelRes: PortOneCancelResult = await cancelPortOnePaymentResult(
    beginResult.providerPaymentId,
    reason
  );

  if (cancelRes.kind === 'UNKNOWN') {
    return {
      status: 202,
      data: { refundId: beginResult.refundId, status: 'PG_REQUESTED' },
    };
  }

  let tx2Client: PoolClient | undefined;
  try {
    tx2Client = await getAdminPool().connect();
    await tx2Client.query('BEGIN');
    if (cancelRes.kind === 'SUCCEEDED') {
      await tx2Client.query(
        'SELECT app.operator_refund_finish($1::uuid, $2::text, $3::text, $4::text)',
        [beginResult.refundId, 'SUCCEEDED', cancelRes.cancellationId, null]
      );
      await tx2Client.query('COMMIT');
      return {
        status: 200,
        data: { refundId: beginResult.refundId, status: 'COMPLETED' },
      };
    } else {
      await tx2Client.query(
        'SELECT app.operator_refund_finish($1::uuid, $2::text, $3::text, $4::text)',
        [beginResult.refundId, 'REJECTED', null, cancelRes.code]
      );
      await tx2Client.query('COMMIT');
      throw new OperatorError(409, 'REFUND_REJECTED');
    }
  } catch (error: any) {
    await tx2Client?.query('ROLLBACK').catch(() => {});
    if (error instanceof OperatorError && error.code === 'REFUND_REJECTED') {
      throw error;
    }
    return {
      status: 202,
      data: { refundId: beginResult.refundId, status: 'PG_REQUESTED' },
    };
  } finally {
    tx2Client?.release();
  }
}
