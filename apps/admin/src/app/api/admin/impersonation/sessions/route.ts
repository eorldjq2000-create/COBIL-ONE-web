import { NextResponse } from 'next/server';
import { verifyAdmin, createErrorResponse } from '@/lib/auth/verifyAdmin';
import { listImpersonationSessions } from '@/lib/impersonation/adminImpersonationService';

export async function GET(req: Request) {
  try {
    await verifyAdmin(req);
    const url = new URL(req.url);
    const company_code = url.searchParams.get('company_code') || url.searchParams.get('cc');

    if (!company_code) {
      return createErrorResponse('INVALID_REQUEST: company_code is required', 400);
    }

    const sessions = await listImpersonationSessions(company_code);
    return NextResponse.json({ ok: true, sessions });
  } catch (caught: unknown) {
    console.error('List impersonation sessions error:', caught);
    const msg = String(caught);
    if (msg.includes('AUTH_MISSING') || msg.includes('AUTH_INVALID')) {
      return createErrorResponse('UNAUTHORIZED', 401);
    }
    return createErrorResponse('INTERNAL_SERVER_ERROR', 500);
  }
}
