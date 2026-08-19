import crypto from 'crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

/**
 * Buffer를 RFC 4648 Base32 문자열로 인코딩합니다.
 */
export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';

  for (let i = 0; i < buffer.length; i++) {
    value = (value << 8) | buffer[i];
    bits += 8;

    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

/**
 * RFC 4648 Base32 문자열을 Buffer로 디코딩합니다.
 */
export function base32Decode(base32Str: string): Buffer {
  const cleaned = base32Str.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;

    value = (value << 5) | idx;
    bits += 5;

    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

/**
 * 160-bit(20바이트) 난수 기반의 Base32 TOTP Secret Key를 생성합니다.
 */
export function generateTotpSecret(): string {
  const randomBytes = crypto.randomBytes(20);
  return base32Encode(randomBytes);
}

/**
 * Google Authenticator 등 앱에서 인식 가능한 otpauth:// URI를 생성합니다.
 */
export function generateOtpAuthUri(accountName: string, issuer: string, secret: string): string {
  const label = encodeURIComponent(issuer) + ':' + encodeURIComponent(accountName);
  const encIssuer = encodeURIComponent(issuer);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encIssuer}&algorithm=SHA1&digits=6&period=30`;
}

/**
 * 특정 카운터(시간 스텝)에 대한 6자리 TOTP 코드를 계산합니다.
 */
export function generateTotpToken(secretBase32: string, counter: number): string {
  const key = base32Decode(secretBase32);
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigInt64BE(BigInt(counter), 0);

  const hmac = crypto.createHmac('sha1', key).update(counterBuffer).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;

  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = binary % 1000000;
  return otp.toString().padStart(6, '0');
}

/**
 * 사용자가 입력한 6자리 OTP 코드가 올바른지 검증합니다.
 * @param secretBase32 Base32 비밀키
 * @param token 사용자가 입력한 6자리 코드
 * @param window 시계 오차 보정 창 (기본 1: -30초, 현재, +30초 검증)
 * @param step 타임 스텝 (기본 30초)
 */
export function verifyTotpToken(
  secretBase32: string,
  token: string,
  window: number = 1,
  step: number = 30
): boolean {
  if (!token || token.trim().length !== 6) {
    return false;
  }

  const cleanToken = token.trim();
  const now = Math.floor(Date.now() / 1000);
  const currentCounter = Math.floor(now / step);

  for (let offset = -window; offset <= window; offset++) {
    const calculatedToken = generateTotpToken(secretBase32, currentCounter + offset);
    if (calculatedToken === cleanToken) {
      return true;
    }
  }

  return false;
}
