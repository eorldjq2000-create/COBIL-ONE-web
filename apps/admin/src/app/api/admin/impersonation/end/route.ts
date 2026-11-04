import { NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyAdmin, createErrorResponse, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { endImpersonationSession } from '@/lib/impersonation/adminImpersonationService';

const endSchema = z.object({
  sid: z.string().min(1, 'sid is required'),
});

export async function POST(req: Request) {
  try {
    const adminSession = await verifyAdmin(req);
    const rawBody = await req.json().catch(() => null);
    const parsed = endSchema.safeParse(rawBody);
    if (!parsed.success) {
      return createErrorResponse('INVALID_REQUEST', 400);
    }

    const { sid } = parsed.data;
    const result = await endImpersonationSession(sid, adminSession);

    await logAuditEvent('IMPERSONATION_END', adminSession, { sid });

    return NextResponse.json(result);
  } catch (caught: unknown) {
    console.error('Impersonation end error:', caught);
    const msg = String(caught);
    if (msg.includes('AUTH_MISSING') || msg.includes('AUTH_INVALID')) return createErrorResponse('UNAUTHORIZED', 401);
    if (msg.includes('SESSION_NOT_FOUND')) return createErrorResponse('SESSION_NOT_FOUND', 404);
    return createErrorResponse('INTERNAL_SERVER_ERROR', 500);
  }
}
