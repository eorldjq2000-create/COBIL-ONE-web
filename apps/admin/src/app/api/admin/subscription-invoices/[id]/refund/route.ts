import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import { z } from 'zod';
import { issueRefundAmendmentInvoice } from '@/lib/subscriptionInvoice/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const RefundSchema = z.object({
  refund_amount: z.number().int().positive().optional(),
  reason: z.string().max(200).optional(),
});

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

  const rateCheck = await checkRateLimit(`admin_sub_invoices_refund_${adminSession.uid}`, 30, 60);
  if (!rateCheck.success) {
    return createErrorResponse('RATE_LIMIT_EXCEEDED: Too many requests.', 429);
  }

  const { id } = await params;
  if (!id) {
    return createErrorResponse('INVALID_REQUEST: id parameter is required.', 400);
  }

  let body: unknown = {};
  try {
    const text = await req.text();
    if (text) body = JSON.parse(text);
  } catch {
    return createErrorResponse('INVALID_REQUEST: Failed to parse JSON body.', 400);
  }

  const parsed = RefundSchema.safeParse(body);
  if (!parsed.success) {
    return createErrorResponse('INVALID_REQUEST: Invalid refund parameters.', 400);
  }

  try {
    const res = await issueRefundAmendmentInvoice(id, {
      refund_amount: parsed.data.refund_amount,
      reason: parsed.data.reason,
      actor: adminSession.email || adminSession.uid,
    });

    if (res.code === 'INVALID_REFUND_AMOUNT') {
      return createErrorResponse('INVALID_REFUND_AMOUNT: ' + (res.message || '환불 금액 오류'), 400);
    }

    await logAuditEvent('ADMIN_REFUND_AMENDMENT_INVOICE', adminSession, {
      payment_id: id,
      refund_invoice_id: res.invoice_id,
      status: res.status,
      ok: res.ok,
    });

    return NextResponse.json({
      success: res.ok,
      invoice_id: res.invoice_id,
      status: res.status,
      message: res.message,
    });
  } catch {
    return createErrorResponse('REFUND_INVOICE_FAILED', 500);
  }
}
