import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import { z } from 'zod';
import { issueSubscriptionInvoice } from '@/lib/subscriptionInvoice/service';
import { listSubscriptionInvoices } from '@/lib/subscriptionInvoice/query';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const IssueSchema = z.object({
  payment_id: z.string().min(1),
});

export async function GET(req: NextRequest) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(req);
  } catch (err: unknown) {
    const errStr = String(err);
    const status = errStr.includes('AUTH_FORBIDDEN') ? 403 : errStr.includes('AUTH') ? 401 : 500;
    return createErrorResponse(errStr.includes('AUTH') ? 'AUTH_FAILED' : 'INTERNAL_ERROR', status);
  }

  const rateCheck = await checkRateLimit(`admin_sub_invoices_get_${adminSession.uid}`, 60, 60);
  if (!rateCheck.success) {
    return createErrorResponse('RATE_LIMIT_EXCEEDED: Too many requests.', 429);
  }

  try {
    const { searchParams } = new URL(req.url);
    const statusParam = searchParams.get('status') as any;
    const company_code = searchParams.get('company_code') || undefined;
    const limit = Number(searchParams.get('limit')) || 50;

    const invoices = await listSubscriptionInvoices({
      status: statusParam || undefined,
      company_code,
      limit,
    });

    return NextResponse.json({ success: true, invoices });
  } catch {
    return createErrorResponse('FETCH_INVOICES_FAILED', 500);
  }
}

export async function POST(req: NextRequest) {
  let adminSession;
  try {
    adminSession = await verifyAdmin(req);
  } catch (err: unknown) {
    const errStr = String(err);
    const status = errStr.includes('AUTH_FORBIDDEN') ? 403 : errStr.includes('AUTH') ? 401 : 500;
    return createErrorResponse(errStr.includes('AUTH') ? 'AUTH_FAILED' : 'INTERNAL_ERROR', status);
  }

  const rateCheck = await checkRateLimit(`admin_sub_invoices_post_${adminSession.uid}`, 30, 60);
  if (!rateCheck.success) {
    return createErrorResponse('RATE_LIMIT_EXCEEDED: Too many requests.', 429);
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return createErrorResponse('INVALID_REQUEST: Failed to parse JSON body.', 400);
  }

  const parsed = IssueSchema.safeParse(body);
  if (!parsed.success) {
    return createErrorResponse('INVALID_REQUEST: payment_id is required.', 400);
  }

  try {
    const res = await issueSubscriptionInvoice(parsed.data.payment_id, {
      actor: adminSession.email || adminSession.uid,
    });

    await logAuditEvent('ADMIN_ISSUE_SUBSCRIPTION_INVOICE', adminSession, {
      payment_id: parsed.data.payment_id,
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
    return createErrorResponse('ISSUE_INVOICE_FAILED', 500);
  }
}
