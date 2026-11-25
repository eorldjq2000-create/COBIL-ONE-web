import * as jose from 'jose';
import { AuthUser } from './types';
import { verifyLocalAccessToken } from './localAuthToken';

let cachedJWKS: ReturnType<typeof jose.createRemoteJWKSet> | null = null;
const cachedSPKI = new Map<string, jose.KeyLike>();
const LICENSE_ALGS = new Set(['EdDSA', 'ES256', 'RS256']);

async function importCachedSPKI(pem: string, alg: string): Promise<jose.KeyLike> {
  const normalized = pem.replace(/\\n/g, '\n');
  const key = `${alg}:${normalized}`;
  const found = cachedSPKI.get(key);
  if (found) return found;
  const imported = await jose.importSPKI(normalized, alg);
  cachedSPKI.set(key, imported);
  return imported;
}

function toAuthUser(payload: jose.JWTPayload): AuthUser {
  if (!payload.sub || typeof payload.sub !== 'string') {
    throw new Error('토큰에 유효한 사용자 ID(sub)가 없습니다');
  }
  return {
    id: payload.sub,
    email: typeof payload.email === 'string' ? payload.email : undefined,
    role: typeof payload.role === 'string' ? payload.role : undefined,
    payload: payload as Record<string, unknown>,
  };
}

async function verifyWithLicenseKey(token: string): Promise<AuthUser> {
  const pem = process.env.LICENSE_PUBLIC_KEY_PEM || process.env.AUTH_PUBLIC_KEY_PEM;
  if (!pem) {
    throw new Error('로컬 인증 검증용 공개키가 설정되지 않았습니다 (LICENSE_PUBLIC_KEY_PEM 필요)');
  }
  const header = jose.decodeProtectedHeader(token);
  const alg = typeof header.alg === 'string' ? header.alg : '';
  if (!LICENSE_ALGS.has(alg)) {
    throw new Error('허용되지 않은 토큰 서명 알고리즘입니다');
  }
  const key = await importCachedSPKI(pem, alg);
  const issuer = process.env.LICENSE_JWT_ISSUER || 'cobil-license-server';
  const audience = process.env.LICENSE_JWT_AUD || process.env.SUPABASE_JWT_AUD || 'cobil-desktop';
  const { payload } = await jose.jwtVerify(token, key, {
    algorithms: [alg],
    issuer,
    audience,
    requiredClaims: ['exp', 'sub', 'iss', 'aud'],
  });
  return toAuthUser(payload);
}

async function verifyWithSupabase(token: string): Promise<AuthUser> {
  const issuer = process.env.SUPABASE_JWT_ISSUER;
  if (!issuer) {
    throw new Error('SUPABASE_JWT_ISSUER 환경변수가 설정되지 않았습니다 (발급자 검증 필수)');
  }
  const audience = process.env.SUPABASE_JWT_AUD || 'authenticated';
  if (!audience) {
    throw new Error('SUPABASE_JWT_AUD 환경변수가 설정되지 않았습니다');
  }

  let key: jose.KeyLike | jose.JWTVerifyGetKey;
  if (process.env.SUPABASE_JWKS_URL) {
    if (!cachedJWKS) {
      cachedJWKS = jose.createRemoteJWKSet(new URL(process.env.SUPABASE_JWKS_URL));
    }
    key = cachedJWKS;
  } else if (process.env.AUTH_PUBLIC_KEY_PEM) {
    key = await importCachedSPKI(process.env.AUTH_PUBLIC_KEY_PEM, 'RS256');
  } else {
    throw new Error('인증 검증용 공개키 설정이 없습니다 (SUPABASE_JWKS_URL 또는 AUTH_PUBLIC_KEY_PEM 필요)');
  }

  const { payload } = await jose.jwtVerify(token, key as jose.KeyLike, {
    algorithms: ['RS256', 'ES256'],
    issuer,
    audience,
    requiredClaims: ['exp', 'sub', 'iss', 'aud'],
  });
  return toAuthUser(payload);
}

export async function verifyAccessToken(token: string): Promise<AuthUser> {
  if (!token || typeof token !== 'string') {
    throw new Error('토큰이 제공되지 않았습니다');
  }

  const isLocalMode = process.env.COBIL_LOCAL_MODE === 'true';
  if (isLocalMode && process.env.LOCAL_SESSION_SECRET?.trim()) {
    try {
      if (jose.decodeProtectedHeader(token).alg === 'HS256') {
        return await verifyLocalAccessToken(token);
      }
    } catch {
      // Fall through to public-key verification if header decoding fails
    }
  }

  const hasSupabaseIssuer = Boolean(process.env.SUPABASE_JWT_ISSUER);
  const hasLicenseKey = Boolean(process.env.LICENSE_PUBLIC_KEY_PEM);

  if (!hasSupabaseIssuer && isLocalMode && (hasLicenseKey || process.env.AUTH_PUBLIC_KEY_PEM)) {
    return verifyWithLicenseKey(token);
  }

  try {
    return await verifyWithSupabase(token);
  } catch (err) {
    if (isLocalMode && hasLicenseKey) {
      return verifyWithLicenseKey(token);
    }
    throw err;
  }
}
