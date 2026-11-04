import { NextResponse } from 'next/server';
import { verifyAdmin, createErrorResponse } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import { listTokenRefundRequests, approveTokenRefund, rejectTokenRefund } from '@/lib/tokens/tokenRefund';

export async function GET(req: Request) {
  try {
    await verifyAdmin(req);
    const requests = await listTokenRefundRequests();
    return NextResponse.json({ success: true, requests });
  } catch (error: any) {
    const msg = error.message || 'AUTH_REQUIRED';
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return createErrorResponse(status === 500 ? 'Internal server error' : msg, status);
  }
}

export async function POST(req: Request) {
  try {
    const adminSession = await verifyAdmin(req);
    const rateLimit = await checkRateLimit(`admin_refund_${adminSession.uid}`, 20, 3600);
    if (!rateLimit.success) {
      return NextResponse.json(
        {
          error: 'RATE_LIMIT_EXCEEDED: Too many refund requests.',
          limit: rateLimit.limit,
          remaining: rateLimit.remaining,
          reset: rateLimit.reset,
        },
        { status: 429 }
      );
    }

    const body = await req.json().catch(() => null);
    const { action, request_id, reason } = body || {};

    if (!request_id || typeof request_id !== 'string') {
      return createErrorResponse('INVALID_REQUEST: request_id is required.', 400);
    }
    if (action !== 'APPROVE' && action !== 'REJECT') {
      return createErrorResponse("INVALID_REQUEST: action must be 'APPROVE' or 'REJECT'.", 400);
    }

    let result;
    if (action === 'APPROVE') {
      if (!adminSession.superAdmin) {
        return createErrorResponse('AUTH_FORBIDDEN: Super admin privileges required for refund approval.', 403);
      }
      result = await approveTokenRefund(adminSession, request_id);
    } else {
      result = await rejectTokenRefund(adminSession, request_id, reason);
    }

    if (!result.success) {
      return createErrorResponse(result.error || 'Refund operation failed', result.status || 400);
    }

    return NextResponse.json(result);
  } catch (error: any) {
    const msg = error.message || 'OPERATION_FAILED';
    const status = msg.includes('AUTH_FORBIDDEN') ? 403 : msg.includes('AUTH') ? 401 : 500;
    return createErrorResponse(status === 500 ? 'Internal server error' : msg, status);
  }
}
