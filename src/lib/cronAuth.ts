import crypto from 'crypto';

/**
 * Vercel Cron 또는 외부 크론 트리거 요청의 인증 헤더(Bearer Token)를
 * CRON_SECRET 환경변수와 상수 시간 비교(timingSafeEqual)로 안전하게 검증합니다.
 *
 * fail-closed 보장:
 * - CRON_SECRET 환경변수가 없거나 빈 문자열인 경우 무조건 false 반환
 * - Authorization 헤더가 없거나 스킴이 Bearer가 아닌 경우 false 반환
 * - Bearer 뒤 토큰이 비어 있거나 길이가 맞지 않는 경우 false 반환
 */
export function isAuthorizedCron(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.trim() === '') {
    return false;
  }

  const authHeader = request.headers.get('authorization') || request.headers.get('Authorization');
  if (!authHeader) {
    return false;
  }

  const prefix = 'Bearer ';
  if (!authHeader.startsWith(prefix)) {
    return false;
  }

  const token = authHeader.slice(prefix.length);
  if (!token || token.trim() === '') {
    return false;
  }

  const tokenBuffer = Buffer.from(token);
  const secretBuffer = Buffer.from(secret);

  if (tokenBuffer.length !== secretBuffer.length) {
    return false;
  }

  return crypto.timingSafeEqual(tokenBuffer, secretBuffer);
}
