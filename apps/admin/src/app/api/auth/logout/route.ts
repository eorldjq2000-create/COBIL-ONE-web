import { NextResponse } from 'next/server';
import { readAccessToken, requireSameOrigin } from '../../../../server/operatorAuth';
import { authRequest, clearSession, noStore } from '../../../../lib/auth/operatorProfile';
import { createErrorResponse } from '../../../../lib/auth/verifyAdmin';

export async function POST(req: Request = new Request('http://localhost/api/auth/logout', { method: 'POST' })) {
  try { requireSameOrigin(req); } catch (error) { return createErrorResponse(error, 403); }
  let response: NextResponse = NextResponse.json({ message: '로그아웃 되었습니다.' }, { headers: noStore });
  try {
    const token = readAccessToken(req);
    await authRequest('/logout?scope=local', token, {}, 'POST');
  } catch (error) {
    if ((error as { status?: number }).status !== 401) response = createErrorResponse(error, 503);
  }
  return clearSession(response);
}
