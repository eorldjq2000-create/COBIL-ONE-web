import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import { retrySubscriptionInvoice } from '@/lib/subscriptionInvoice/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(req);
  } catch (err: unknown) {
    const errStr = String(err);
    const status = errStr.includes('AUTH_FORBIDDEN') ? 403 : errStr.includes('AUTH') ? 401 : 500;
    return createErrorResponse(errStr.includes('AUTH') ? 'AUTH_FAILED' : 'INTERNAL_ERROR', status);
  }

  const rateCheck = await checkRateLimit(`admin_sub_invoices_retry_${adminSession.uid}`, 30, 60);
  if (!rateCheck.success) {
    return createErrorResponse('RATE_LIMIT_EXCEEDED: Too many requests.', 429);
  }

  const { id } = await params;
  if (!id) {
    return createErrorResponse('INVALID_REQUEST: id parameter is required.', 400);
  }

  try {
    const res = await retrySubscriptionInvoice(id, adminSession.email || adminSession.uid);

    if (res.httpStatus === 409 || res.code === 'ALREADY_ISSUED') {
      return createErrorResponse('ALREADY_ISSUED: 이미 발행 완료된 세금계산서입니다.', 409);
    }

    await logAuditEvent('ADMIN_RETRY_SUBSCRIPTION_INVOICE', adminSession, {
      invoice_id: id,
      status: res.status,
      ok: res.ok,
    });

    return NextResponse.json({
      success: res.ok,
      invoice_id: id,
      status: res.status,
      message: 'message' in res ? res.message : undefined,
    });
  } catch {
    return createErrorResponse('RETRY_INVOICE_FAILED', 500);
  }
}
