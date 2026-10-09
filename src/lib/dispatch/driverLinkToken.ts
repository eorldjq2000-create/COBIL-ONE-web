import { randomBytes, createHash, timingSafeEqual } from 'crypto';

export interface DriverLinkToken {
  linkId: string;
  secret: string;
  token: string;
}

export interface ParsedDriverLinkToken {
  linkId: string;
  secret: string;
}

const DRIVER_TOKEN_REGEX = /^drv_([0-9a-f]{16})_([A-Za-z0-9_-]{43})$/;

/**
 * 기사 접근 링크 토큰 생성
 * - linkId: 16 hex (8 bytes)
 * - secret: 43 base64url (32 bytes)
 * - token: `drv_${linkId}_${secret}`
 */
export function generateDriverLinkToken(): DriverLinkToken {
  const linkId = randomBytes(8).toString('hex');
  const secret = randomBytes(32).toString('base64url');
  const token = `drv_${linkId}_${secret}`;
  return { linkId, secret, token };
}

/**
 * 토큰 문자열 검증 및 파싱
 * 형식 깨진 토큰, 공백, 빈 값, 접두어 다름, 길이 다름 모두 null 반환
 */
export function parseDriverLinkToken(raw: unknown): ParsedDriverLinkToken | null {
  if (typeof raw !== 'string') {
    return null;
  }
  const match = DRIVER_TOKEN_REGEX.exec(raw);
  if (!match) {
    return null;
  }
  return {
    linkId: match[1],
    secret: match[2],
  };
}

/**
 * 토큰 SHA-256 해시 (DB 저장용)
 */
export function hashDriverToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/**
 * 상수 시간 해시 비교
 * 길이가 다를 경우 예외 없이 false 반환
 */
export function driverTokenHashEquals(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') {
    return false;
  }
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}
