import * as jose from 'jose';
import { AuthUser } from './types';

let cachedJWKS: ReturnType<typeof jose.createRemoteJWKSet> | null = null;
let cachedKeyPem: string | null = null;
let cachedSPKI: jose.KeyLike | null = null;

export async function verifyAccessToken(token: string): Promise<AuthUser> {
  if (!token || typeof token !== 'string') {
    throw new Error('토큰이 제공되지 않았습니다');
  }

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
    const pem = process.env.AUTH_PUBLIC_KEY_PEM;
    if (pem !== cachedKeyPem || !cachedSPKI) {
      cachedKeyPem = pem;
      cachedSPKI = await jose.importSPKI(pem, 'RS256');
    }
    key = cachedSPKI;
  } else {
    throw new Error('인증 검증용 공개키 설정이 없습니다 (SUPABASE_JWKS_URL 또는 AUTH_PUBLIC_KEY_PEM 필요)');
  }

  const verifyOptions: jose.JWTVerifyOptions = {
    algorithms: ['RS256', 'ES256'],
    issuer,
    audience,
    requiredClaims: ['exp', 'sub', 'iss', 'aud'],
  };

  const { payload } = await jose.jwtVerify(token, key as any, verifyOptions);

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
