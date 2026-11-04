import { createPublicKey, createVerify } from 'crypto';

// Google의 공개 인증서 캐시
let cachedCerts: Record<string, string> | null = null;
let cacheExpiry = 0;

/**
 * Google의 공개 인증서를 가져옵니다.
 * firebase-admin/auth의 verifyIdToken()은 내부적으로 jwks-rsa → jose를 사용하는데,
 * jose v6이 ESM 전용이라 Vercel 서버리스에서 ERR_REQUIRE_ESM 에러가 발생합니다.
 * 이 함수는 그 의존성을 완전히 우회합니다.
 */
async function getGoogleCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedCerts && now < cacheExpiry) {
    return cachedCerts;
  }

  const res = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  
  if (!res.ok) {
    throw new Error(`Failed to fetch Google certs: ${res.status}`);
  }

  // Cache-Control 헤더에서 max-age 추출
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAge = maxAgeMatch ? parseInt(maxAgeMatch[1], 10) : 3600;
  
  cachedCerts = await res.json();
  cacheExpiry = now + maxAge * 1000;
  
  return cachedCerts!;
}

/**
 * Base64URL 디코딩
 */
function base64UrlDecode(str: string): Buffer {
  // Base64URL → Base64 변환
  let base64 = str.replace(/-/g, '+').replace(/_/g, '/');
  // 패딩 추가
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  return Buffer.from(base64, 'base64');
}

/**
 * Firebase ID 토큰을 직접 검증합니다.
 * firebase-admin의 verifyIdToken() 대체 함수입니다.
 * Node.js 내장 crypto 모듈만 사용하므로 ESM 충돌이 없습니다.
 */
export async function verifyFirebaseIdToken(
  idToken: string,
  projectId: string
): Promise<{ uid: string; [key: string]: any }> {
  // 1. JWT 파싱
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid ID token: not a valid JWT');
  }

  const headerJson = base64UrlDecode(parts[0]).toString('utf8');
  const payloadJson = base64UrlDecode(parts[1]).toString('utf8');
  
  let header: any;
  let payload: any;
  
  try {
    header = JSON.parse(headerJson);
    payload = JSON.parse(payloadJson);
  } catch {
    throw new Error('Invalid ID token: failed to parse JWT');
  }

  // 2. 헤더 검증
  if (header.alg !== 'RS256') {
    throw new Error(`Invalid ID token: expected RS256 algorithm, got ${header.alg}`);
  }
  
  if (!header.kid) {
    throw new Error('Invalid ID token: missing kid in header');
  }

  // 3. 페이로드 기본 검증
  const now = Math.floor(Date.now() / 1000);
  
  if (!payload.exp || payload.exp < now) {
    throw new Error('Invalid ID token: token has expired');
  }
  
  if (!payload.iat || payload.iat > now + 300) {
    throw new Error('Invalid ID token: issued in the future');
  }
  
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error(`Invalid ID token: wrong issuer. Expected project ${projectId}`);
  }
  
  if (payload.aud !== projectId) {
    throw new Error(`Invalid ID token: wrong audience. Expected project ${projectId}`);
  }
  
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('Invalid ID token: missing or invalid sub claim');
  }

  // 4. 서명 검증
  const certs = await getGoogleCerts();
  const cert = certs[header.kid];
  
  if (!cert) {
    throw new Error(`Invalid ID token: no matching certificate for kid ${header.kid}`);
  }

  const signatureData = `${parts[0]}.${parts[1]}`;
  const signature = base64UrlDecode(parts[2]);

  const publicKey = createPublicKey(cert);
  const verifier = createVerify('RSA-SHA256');
  verifier.update(signatureData);
  
  const isValid = verifier.verify(publicKey, signature);
  
  if (!isValid) {
    throw new Error('Invalid ID token: signature verification failed');
  }

  // 5. uid 반환
  return {
    uid: payload.sub,
    email: payload.email,
    email_verified: payload.email_verified,
    ...payload,
  };
}
