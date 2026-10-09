import { createHmac, randomBytes, timingSafeEqual } from 'crypto';

export const DRIVER_SESSION_COOKIE_NAME = '__Secure-cobil_drv';
export const DRIVER_PRE_COOKIE_NAME = '__Secure-cobil_drv_pre';

export interface DriverLinkForPreCookie {
  id: string;
  pre_epoch?: number | null;
  token_consumed_at?: number | null;
  [key: string]: unknown;
}

/**
 * 사전 상태 칸 서명 쿠키 생성 (순수 함수)
 * {linkId}.{nonce}.{exp}.{sig}
 * nonce: 16 bytes base64url
 * exp: floor(nowMs / 1000) + 600
 * sig: HMAC-SHA256(secret, `pre:${linkId}:${nonce}:${exp}:${preEpoch}`) base64url
 */
export function signPreCookie(
  secret: string,
  linkId: string,
  preEpoch: number,
  nowMs: number
): string {
  const nonce = randomBytes(16).toString('base64url');
  const exp = Math.floor(nowMs / 1000) + 600;
  const payload = `pre:${linkId}:${nonce}:${exp}:${preEpoch}`;
  const sig = createHmac('sha256', secret).update(payload).digest('base64url');
  return `${linkId}.${nonce}.${exp}.${sig}`;
}

/**
 * 사전 상태 칸 서명 쿠키 검증 (순수 함수)
 * 형식·linkId 일치·exp > now·서명(timingSafeEqual, 길이 다르면 예외 없이 거부)·link.token_consumed_at == null 확인
 * 칸 정보를 DB에 저장하지 않음
 */
export function verifyPreCookie(
  secret: string,
  value: unknown,
  link: DriverLinkForPreCookie | null | undefined,
  nowMs: number
): boolean {
  if (typeof value !== 'string' || !value) {
    return false;
  }
  if (!link || !link.id) {
    return false;
  }
  if (link.token_consumed_at != null) {
    return false;
  }

  const parts = value.split('.');
  if (parts.length !== 4) {
    return false;
  }

  const [cookieLinkId, nonce, expStr, sig] = parts;
  if (cookieLinkId !== link.id) {
    return false;
  }

  const expSec = Number(expStr);
  if (!Number.isInteger(expSec) || expSec < 0) {
    return false;
  }
  const nowSec = Math.floor(nowMs / 1000);
  if (expSec <= nowSec) {
    return false;
  }

  const preEpoch = link.pre_epoch ?? 0;
  const payload = `pre:${cookieLinkId}:${nonce}:${expStr}:${preEpoch}`;
  const expectedSig = createHmac('sha256', secret).update(payload).digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) {
    return false;
  }

  return timingSafeEqual(sigBuf, expectedBuf);
}

/**
 * 기사 세션 Set-Cookie 직렬화
 */
export function serializeDriverSessionCookie(value: string, maxAgeSec?: number): string {
  const maxAgePart = typeof maxAgeSec === 'number' ? `; Max-Age=${maxAgeSec}` : '';
  return `${DRIVER_SESSION_COOKIE_NAME}=${value}; Path=/driver; HttpOnly; Secure; SameSite=Strict${maxAgePart}`;
}

/**
 * 기사 사전 상태 Set-Cookie 직렬화 (기본 600초)
 */
export function serializePreCookie(value: string, maxAgeSec: number = 600): string {
  const maxAgePart = typeof maxAgeSec === 'number' ? `; Max-Age=${maxAgeSec}` : '';
  return `${DRIVER_PRE_COOKIE_NAME}=${value}; Path=/driver; HttpOnly; Secure; SameSite=Strict${maxAgePart}`;
}

/**
 * 기사 관련 쿠키 삭제용 Set-Cookie 헤더 배열
 */
export function clearDriverCookies(): string[] {
  return [
    `${DRIVER_SESSION_COOKIE_NAME}=; Path=/driver; HttpOnly; Secure; SameSite=Strict; Max-Age=0`,
    `${DRIVER_PRE_COOKIE_NAME}=; Path=/driver; HttpOnly; Secure; SameSite=Strict; Max-Age=0`,
  ];
}
