import { z } from 'zod';
import { clearBrowserSession } from '@/server/auth/browserSessionCookie';
import { formatErrorResponse, httpErrorResponse } from '@/server/http/errors';
import { verifyAccessToken } from '@/server/auth/verifyAccessToken';

// 브라우저 자신의 쿠키 만료만 허용하며 교차 출처 호출은 거부한다.
export async function DELETE(request: Request): Promise<Response> {
  try {
    const bearer = request.headers.get('authorization')?.match(/^Bearer (\S+)$/);
    if (!bearer) return formatErrorResponse(401, 'UNAUTHORIZED', '인증 토큰이 누락되었습니다');
    try { await verifyAccessToken(bearer[1]); }
    catch { return formatErrorResponse(401, 'UNAUTHORIZED', '유효하지 않거나 만료된 토큰입니다'); }
    const origin = request.headers.get('origin');
    if ((origin && origin !== new URL(request.url).origin) || request.headers.get('x-cobil-session') !== 'clear') {
      return formatErrorResponse(403, 'FORBIDDEN', '요청 출처를 확인할 수 없습니다');
    }
    if (!z.uuid().safeParse(request.headers.get('idempotency-key')).success) {
      return formatErrorResponse(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key 헤더가 필요합니다');
    }
    return clearBrowserSession(new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } }), request);
  } catch (error) {
    return httpErrorResponse(error);
  }
}

