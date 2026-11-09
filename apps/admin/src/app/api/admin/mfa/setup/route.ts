import { NextResponse } from 'next/server';
import { z } from 'zod';
import { verifyAdmin, createErrorResponse } from '../../../../../lib/auth/verifyAdmin';
import { OperatorError, requireSameOrigin } from '../../../../../server/operatorAuth';
import { authRequest, getFactors, noStore } from '../../../../../lib/auth/operatorProfile';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    requireSameOrigin(req);
    const session = await verifyAdmin(req, { mfaPending: true });
    const factors = await getFactors(session);
    if (factors.some((item) => item.status === 'verified')) {
      throw new OperatorError(409, 'MFA_ALREADY_ENROLLED');
    }
    // 이전 등록 화면에서 버린 미검증 시드만 정리한다. 검증된 인증기는 지우지 않는다.
    for (const pending of factors) await authRequest(`/factors/${pending.id}`, session.sessionToken, undefined, 'DELETE');
    const result = await authRequest('/factors', session.sessionToken, { factor_type: 'totp', issuer: 'COBIL' });
    const parsed = z.object({ id: z.string().uuid(), totp: z.object({ uri: z.string().startsWith('otpauth://totp/'), secret: z.string().regex(/^[A-Z2-7]+=*$/) }) }).safeParse(result);
    if (!parsed.success) throw new OperatorError(503, 'AUTH_UNAVAILABLE');
    return NextResponse.json({ factorId: parsed.data.id, otpauthUrl: parsed.data.totp.uri, secret: parsed.data.totp.secret }, { headers: noStore });
  } catch (error) { return createErrorResponse(error, 503); }
}

export async function DELETE(req: Request) {
  try {
    requireSameOrigin(req);
    const session = await verifyAdmin(req, { mfaPending: true });
    const parsed = z.object({ factorId: z.string().uuid() }).strict().safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new OperatorError(400, 'INVALID_REQUEST');
    const factors = await getFactors(session);
    const pending = factors.find((item) => item.id === parsed.data.factorId && item.status === 'unverified');
    if (pending) await authRequest(`/factors/${pending.id}`, session.sessionToken, undefined, 'DELETE');
    return NextResponse.json({ cancelled: true }, { headers: noStore });
  } catch (error) { return createErrorResponse(error, 503); }
}
