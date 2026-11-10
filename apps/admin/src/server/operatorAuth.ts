import { verifyAccessToken } from '../../../../src/server/auth/verifyAccessToken';
import { resolveIdentity } from '../../../../src/server/auth/resolveIdentity';
import { getAdminPool } from '../../../../src/server/db/adminPool';
export { getAdminPool } from '../../../../src/server/db/adminPool';
import type { AdminMfaOutcome, AdminMfaGraceInfo } from '../lib/auth/adminMfaPolicy';

export const ACCESS_COOKIE = 'cobil_operator_access';
export const REFRESH_COOKIE = 'cobil_operator_refresh';
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class OperatorError extends Error {
  constructor(public readonly status: number, message: string, public readonly code = message) {
    super(message);
  }
}

export interface OperatorProfile {
  authUserId: string;
  operatorId: string;
  displayName: string | null;
  status: 'ACTIVE';
  aal: 'aal1' | 'aal2';
  operatorMfaOk: boolean;
}

export interface OperatorSession {
  uid: string;
  operatorId?: string;
  email: string | null;
  role: string;
  sessionToken: string;
  sessionId?: string;
  superAdmin?: boolean;
  authTime?: number;
  aal?: 'aal1' | 'aal2';
  mfa?: { outcome: AdminMfaOutcome; grace?: AdminMfaGraceInfo };
}

export function readCookie(req: Request, name: string): string | undefined {
  const values = (req.headers.get('cookie') || '').split(';')
    .map((part) => part.trim()).filter((part) => part.startsWith(`${name}=`));
  if (values.length > 1) throw new OperatorError(401, 'AUTH_INVALID');
  return values[0]?.slice(name.length + 1);
}

export function readAccessToken(req: Request): string {
  const header = req.headers.get('authorization');
  const token = header === null ? readCookie(req, ACCESS_COOKIE) : /^Bearer ([^\s,]+)$/i.exec(header)?.[1];
  if (!token) throw new OperatorError(401, header === null ? 'AUTH_MISSING' : 'AUTH_INVALID');
  if (!/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) {
    throw new OperatorError(401, 'AUTH_INVALID');
  }
  return token;
}

export async function verifiedUser(token: string) {
  if (!process.env.SUPABASE_JWT_ISSUER?.trim() ||
      !(process.env.SUPABASE_JWKS_URL?.trim() || process.env.AUTH_PUBLIC_KEY_PEM?.trim())) {
    throw new OperatorError(503, 'AUTH_UNAVAILABLE');
  }
  try {
    const user = await verifyAccessToken(token);
    if (!UUID.test(user.id)) throw new OperatorError(401, 'AUTH_INVALID');
    return user;
  } catch (error) {
    if (error instanceof OperatorError) throw error;
    const code = (error as { code?: string })?.code;
    if (error instanceof Error && error.message === '토큰에 유효한 사용자 ID(sub)가 없습니다') {
      throw new OperatorError(401, 'AUTH_INVALID');
    }
    const invalid = ['ERR_JWT_EXPIRED', 'ERR_JWT_CLAIM_VALIDATION_FAILED', 'ERR_JWS_SIGNATURE_VERIFICATION_FAILED',
      'ERR_JWS_INVALID', 'ERR_JWT_INVALID', 'ERR_JOSE_ALG_NOT_ALLOWED', 'ERR_JWKS_NO_MATCHING_KEY'];
    throw new OperatorError(invalid.includes(code || '') ? 401 : 503,
      invalid.includes(code || '') ? 'AUTH_INVALID' : 'AUTH_UNAVAILABLE');
  }
}

const pendingRoutes = new Set([
  'GET /api/v2/operator/me',
  'GET /api/admin/mfa/status',
  'POST /api/admin/mfa/setup',
  'DELETE /api/admin/mfa/setup',
  'POST /api/admin/mfa/enroll',
  'POST /api/admin/mfa/verify',
]);

export async function authenticateOperator(req: Request, opts?: { mfaPending?: boolean }): Promise<OperatorSession> {
  const isCookieAuth = req.headers.get('authorization') === null;
  const method = req.method.toUpperCase();
  if (isCookieAuth && method !== 'GET' && method !== 'HEAD') {
    requireSameOrigin(req);
  }
  const token = readAccessToken(req);
  const user = await verifiedUser(token);
  const tokenAal = user.payload.aal;
  if (tokenAal !== 'aal1' && tokenAal !== 'aal2') throw new OperatorError(403, 'AUTH_MFA_REQUIRED', 'MFA_REQUIRED');
  let aal: 'aal1' | 'aal2' = tokenAal;
  const client = await Promise.resolve().then(() => getAdminPool().connect())
    .catch(() => { throw new OperatorError(503, 'AUTH_UNAVAILABLE'); });
  try {
    const identity = await resolveIdentity(client, user.id);
    if (!identity.operator || identity.operator.status !== 'ACTIVE') throw new OperatorError(403, 'AUTH_FORBIDDEN');
    if (!UUID.test(identity.operator.id)) throw new OperatorError(503, 'AUTH_UNAVAILABLE');
    const sessionId = typeof user.payload.session_id === 'string' && UUID.test(user.payload.session_id)
      ? user.payload.session_id : undefined;
    let approvedAt: number | undefined;
    if (aal === 'aal2') {
      const result = sessionId ? await client.query<{ verified_at: number | null }>(
        'SELECT app.operator_mfa_session_time($1::uuid, $2::uuid) AS verified_at',
        [identity.operator.id, sessionId],
      ) : null;
      const at = result?.rows[0]?.verified_at;
      if (typeof at === 'number' && Number.isFinite(at) && at > 0) approvedAt = at;
      else if (at !== null && sessionId) throw new OperatorError(503, 'AUTH_UNAVAILABLE');
      if (!approvedAt) aal = 'aal1';
    }
    const pending = opts?.mfaPending === true && pendingRoutes.has(`${req.method} ${new URL(req.url).pathname}`);
    if (aal !== 'aal2' && !pending) throw new OperatorError(403, 'AUTH_MFA_REQUIRED', 'MFA_REQUIRED');
    const amr = Array.isArray(user.payload.amr) ? user.payload.amr : [];
    const verifiedAt = amr.filter((entry) => entry?.method === 'totp' && Number.isFinite(entry.timestamp))
      .map((entry) => entry.timestamp as number).sort((a, b) => b - a)[0];
    const session: OperatorSession = {
      uid: user.id, operatorId: identity.operator.id, role: 'admin',
      email: null, sessionToken: token, sessionId, superAdmin: false,
      aal, authTime: approvedAt === undefined ? undefined : Math.min(verifiedAt ?? approvedAt, approvedAt),
      mfa: { outcome: aal === 'aal2' ? 'ok' : 'challenge' },
    };
    // 옛 서버 호출부만 읽는다. JSON 응답·객체 펼침으로 자격증명이 새지 않는다.
    Object.defineProperty(session, 'sessionToken', { enumerable: false });
    Object.defineProperty(session, 'email', { enumerable: false });
    Object.defineProperty(session, 'sessionId', { enumerable: false });
    return session;
  } catch (error) {
    if (error instanceof OperatorError) throw error;
    throw new OperatorError(503, 'AUTH_UNAVAILABLE');
  } finally {
    client.release();
  }
}

export function publicProfile(session: OperatorSession): OperatorProfile {
  return {
    authUserId: session.uid, operatorId: session.operatorId!, displayName: null,
    status: 'ACTIVE', aal: session.aal!, operatorMfaOk: session.aal === 'aal2',
  };
}

export function requireSameOrigin(req: Request): void {
  const origin = req.headers.get('origin');
  if (req.headers.get('sec-fetch-site') === 'cross-site' || (origin && origin !== new URL(req.url).origin)) {
    throw new OperatorError(403, 'AUTH_FORBIDDEN');
  }
}
