import { NextRequest, NextResponse } from 'next/server';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import { requestBuyerBizInfo } from '@/lib/subscriptionInvoice/query';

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

  const rateCheck = await checkRateLimit(`admin_sub_invoices_biz_${adminSession.uid}`, 30, 60);
  if (!rateCheck.success) {
    return createErrorResponse('RATE_LIMIT_EXCEEDED: Too many requests.', 429);
  }

  const { id } = await params;
  if (!id) {
    return createErrorResponse('INVALID_REQUEST: id parameter is required.', 400);
  }

  try {
    const ok = await requestBuyerBizInfo(id, adminSession.email || adminSession.uid);
    if (!ok) {
      return createErrorResponse('NOT_FOUND: Invoice does not exist.', 404);
    }

    await logAuditEvent('ADMIN_REQUEST_BUYER_BIZINFO', adminSession, {
      invoice_id: id,
      requested_at: new Date().toISOString(),
    });

    return NextResponse.json({
      success: true,
      message: '고객사에 사업자정보 등록 요청이 기록되었습니다.',
    });
  } catch {
    return createErrorResponse('REQUEST_BIZINFO_FAILED', 500);
  }
}
