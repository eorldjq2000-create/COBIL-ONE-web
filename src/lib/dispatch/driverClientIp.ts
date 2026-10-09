import { isIP } from 'net';

/**
 * 기사 클라이언트 IP 추출
 * - x-vercel-forwarded-for 첫 값 -> x-real-ip -> 없으면 null
 * - x-forwarded-for 는 신뢰하지 않고 무시 (클라이언트 위조 가능)
 * - 'unknown' 문자열 반환 금지
 * - IPv4 / IPv6 유효 형식만 반환 (그 외 null)
 */
export function driverClientIp(headers: Headers): string | null {
  const vff = headers.get('x-vercel-forwarded-for');
  if (vff && vff.trim().length > 0) {
    const candidate = vff.split(',')[0].trim();
    if (candidate && isIP(candidate) !== 0) {
      return candidate;
    }
  }

  const real = headers.get('x-real-ip');
  if (real && real.trim().length > 0) {
    const candidate = real.split(',')[0].trim();
    if (candidate && isIP(candidate) !== 0) {
      return candidate;
    }
  }

  return null;
}
