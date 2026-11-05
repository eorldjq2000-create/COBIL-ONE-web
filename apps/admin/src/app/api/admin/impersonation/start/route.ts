import { NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { checkRateLimit } from '@/lib/rateLimit';
import { startImpersonationSession } from '@/lib/impersonation/adminImpersonationService';

const startSchema = z.object({
  company_code: z.string().min(1, 'company_code is required'),
  code: z.string().regex(/^\d{6}$/, 'Code must be 6 digits'),
  mfa_code: z.string().optional(),
});

export async function POST(req: Request) {
  try {
    const adminSession = await verifyAdmin(req);
    if (!adminSession.superAdmin) {
      return createErrorResponse('AUTH_FORBIDDEN: Only superAdmin can start impersonation.', 403);
    }

    const rate = await checkRateLimit(`imp_start:${adminSession.uid}`, 10, 600);
    if (!rate.success) {
      return NextResponse.json({ error: 'RATE_LIMIT_EXCEEDED' }, { status: 429 });
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = startSchema.safeParse(rawBody);
    if (!parsed.success) {
      return createErrorResponse('INVALID_REQUEST', 400);
    }

    const { company_code, code, mfa_code } = parsed.data;
    const result = await startImpersonationSession(
      { company_code, code, mfa_code },
      adminSession
    );

    await logAuditEvent('IMPERSONATION_START', adminSession, {
      company_code,
      sid: result.session.sid,
      code_last4: code.slice(-4),
      target_uid: result.session.target_uid,
    });

    return NextResponse.json(result, { status: 201 });
  } catch (caught: unknown) {
    console.error('Impersonation start error:', caught);
    const msg = String(caught);
    if (msg.includes('AUTH_MISSING') || msg.includes('AUTH_INVALID')) return createErrorResponse('UNAUTHORIZED', 401);
    if (msg.includes('MFA_REQUIRED')) return createErrorResponse('MFA_REQUIRED', 403);
    if (msg.includes('MFA_FAILED')) return createErrorResponse('MFA_FAILED', 403);
    if (msg.includes('INVALID_GRANT_CODE')) return createErrorResponse('INVALID_GRANT_CODE', 404);
    if (msg.includes('GRANT_EXPIRED')) return createErrorResponse('GRANT_EXPIRED', 410);
    return createErrorResponse('INTERNAL_SERVER_ERROR', 500);
  }
}
