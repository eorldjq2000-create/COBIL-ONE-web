import { NextResponse } from 'next/server';
import { z } from 'zod';
import { authenticateOperator, publicProfile, OperatorError, readAccessToken, readCookie, REFRESH_COOKIE, requireSameOrigin, verifiedUser } from '../../../../../server/operatorAuth';
import { authRequest, clearSession, noStore, setSession } from '../../../../../lib/auth/operatorProfile';
import { createErrorResponse } from '../../../../../lib/auth/verifyAdmin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const credentials = z.discriminatedUnion('action', [
  z.object({ action: z.literal('signin'), email: z.string().email().max(254), password: z.string().min(1).max(1024) }).strict(),
  z.object({ action: z.literal('refresh') }).strict(),
  z.object({ action: z.literal('reauth'), password: z.string().min(1).max(1024) }).strict(),
]);

export async function GET(req: Request) {
  try {
    const session = await authenticateOperator(req, { mfaPending: true });
    return NextResponse.json(publicProfile(session), { headers: noStore });
  } catch (error) { return createErrorResponse(error, 503); }
}

/** 같은 출처 BFF: 브라우저에는 공개 신원만, 자격증명은 HttpOnly 쿠키만. */
export async function POST(req: Request) {
  let action: string | undefined;
  try {
    requireSameOrigin(req);
    if (Number(req.headers.get('content-length')) > 4096) throw new OperatorError(413, 'INVALID_REQUEST');
    const parsed = credentials.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new OperatorError(400, 'INVALID_REQUEST');
    const body = parsed.data;
    action = body.action;
    let tokens: any;
    let expectedUid: string | undefined;
    if (body.action === 'refresh') {
      const refresh = readCookie(req, REFRESH_COOKIE);
      if (!refresh || /[\s;,]/.test(refresh)) throw new OperatorError(401, 'AUTH_MISSING');
      tokens = await authRequest('/token?grant_type=refresh_token', undefined, { refresh_token: refresh });
    } else if (body.action === 'reauth') {
      const user = await verifiedUser(readAccessToken(req));
      expectedUid = user.id;
      if (!user.email) throw new OperatorError(401, 'AUTH_INVALID');
      tokens = await authRequest('/token?grant_type=password', undefined, { email: user.email, password: body.password });
    } else {
      tokens = await authRequest('/token?grant_type=password', undefined, { email: body.email, password: body.password });
    }
    await verifiedUser(tokens.access_token);
    const identityRequest = new Request(new URL('/api/v2/operator/me', req.url), {
      headers: { authorization: `Bearer ${tokens.access_token}` },
    });
    const session = await authenticateOperator(identityRequest, { mfaPending: true });
    const response = NextResponse.json(publicProfile(session), { headers: noStore });
    return await setSession(response, tokens, expectedUid);
  } catch (error) {
    const response = createErrorResponse(error, 503);
    return action === 'signin' || (action === 'refresh' && response.status === 401) ? clearSession(response) : response;
  }
}
