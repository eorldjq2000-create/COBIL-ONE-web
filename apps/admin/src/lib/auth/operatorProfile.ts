import { NextResponse } from 'next/server';
import { z } from 'zod';
import { safeFetch } from '../../../../../src/server/outbound/send';
import type { PoolClient } from 'pg';
import { ACCESS_COOKIE, REFRESH_COOKIE, UUID, OperatorError, verifiedUser, getAdminPool, type OperatorSession } from '../../server/operatorAuth';
import { authenticateOperator } from '../../server/operatorAuth';
import { logAuditEvent } from '../../server/operatorAudit';

export async function checkTotpRateLimit(operatorId: string, step: bigint): Promise<void> {
  let client: PoolClient | undefined;
  try {
    client = await getAdminPool().connect();
    const res = await client.query<{ status: string }>(
      'SELECT app.verify_totp_rate_limit($1::uuid, $2::bigint) AS status',
      [operatorId, step.toString()],
    );
    const status = res.rows[0]?.status;
    if (status === 'LOCKED') throw new OperatorError(429, 'ACCOUNT_LOCKED', 'ACCOUNT_LOCKED');
    if (status === 'STEP_REUSED') throw new OperatorError(400, 'INVALID_CODE', 'INVALID_CODE');
    if (status !== 'OK') throw new OperatorError(503, 'AUTH_UNAVAILABLE');
  } catch (error) {
    if (error instanceof OperatorError) throw error;
    throw new OperatorError(503, 'AUTH_UNAVAILABLE');
  } finally {
    client?.release();
  }
}

export async function recordTotpAttempt(operatorId: string, step: bigint, success: boolean, sessionId?: string, action?: string): Promise<string> {
  let client: PoolClient | undefined;
  try {
    client = await getAdminPool().connect();
    const res = await client.query<{ status: string }>(
      success ? 'SELECT app.complete_operator_mfa($1::uuid, $2::bigint, $3::uuid, $4::text) AS status'
        : 'SELECT app.record_totp_result($1::uuid, $2::bigint, $3::boolean) AS status',
      success ? [operatorId, step.toString(), sessionId, action] : [operatorId, step.toString(), false],
    );
    const status = res.rows[0]?.status;
    if (!['OK', 'FAILED', 'LOCKED', 'STEP_REUSED'].includes(status)) throw new OperatorError(503, 'AUTH_UNAVAILABLE');
    return status;
  } catch {
    throw new OperatorError(503, success ? 'AUDIT_UNAVAILABLE' : 'AUTH_UNAVAILABLE');
  } finally {
    client?.release();
  }
}

const factor = z.object({ id: z.string().uuid(), factor_type: z.literal('totp'), status: z.enum(['verified', 'unverified']) });
export const codeInput = z.object({ factorId: z.string().uuid(), code: z.string().regex(/^\d{6}$/) }).strict();
export const companySchema = z.object({ id: z.string().uuid(), code: z.string(), name: z.string(), status: z.string() });
export const noStore = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };

/** Supabase Auth 전용 최소 송신. 서비스 역할 키는 쓰지 않는다. */
export async function authRequest(path: string, token?: string, body?: Record<string, unknown>, method?: string) {
  const rawUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!rawUrl?.trim() || !anon?.trim()) throw new OperatorError(503, 'AUTH_UNAVAILABLE');
  let base: URL;
  try { base = new URL(rawUrl); } catch { throw new OperatorError(503, 'AUTH_UNAVAILABLE'); }
  if (base.username || base.password || base.search || base.hash || base.pathname !== '/' ||
      (base.protocol !== 'https:' && !(process.env.NODE_ENV !== 'production' &&
        base.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(base.hostname)))) {
    throw new OperatorError(503, 'AUTH_UNAVAILABLE');
  }
  if (!/^\/(user|logout\?scope=local|token\?grant_type=(password|refresh_token)|factors(?:\/[0-9a-f-]{36}(?:\/challenge|\/verify)?)?)$/.test(path)) {
    throw new OperatorError(400, 'INVALID_REQUEST');
  }
  const allowedKeys = path === '/token?grant_type=password' ? ['email', 'password']
    : path === '/token?grant_type=refresh_token' ? ['refresh_token']
    : path === '/factors' ? ['factor_type', 'issuer']
    : path.endsWith('/verify') ? ['challenge_id', 'code'] : [];
  if (body && Object.keys(body).some((key) => !allowedKeys.includes(key))) {
    throw new OperatorError(400, 'INVALID_REQUEST');
  }
  let response: Response;
  try {
    response = await safeFetch(new URL(`/auth/v1${path}`, base), {
      method: method || (body ? 'POST' : 'GET'), redirect: 'error', cache: 'no-store', timeoutMs: 10000,
      headers: { apikey: anon, ...(token ? { Authorization: `Bearer ${token}` } : {}), 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
      // Auth 공급자에게 인증에 필요한 필드만 보낸다. 공용 감사에는 값이 기록되지 않는다.
      allowedKeys,
    });
  } catch { throw new OperatorError(503, 'AUTH_UNAVAILABLE'); }
  if (!response.ok) {
    if (response.status === 429) throw new OperatorError(429, 'RATE_LIMIT_EXCEEDED');
    if (response.status >= 500) throw new OperatorError(503, 'AUTH_UNAVAILABLE');
    throw new OperatorError(path.startsWith('/token') ? 401 : 400, path.startsWith('/token') ? 'AUTH_INVALID' : 'INVALID_CODE');
  }
  if (response.status === 204) return {};
  try { return await response.json(); } catch { throw new OperatorError(503, 'AUTH_UNAVAILABLE'); }
}

export async function getFactors(session: OperatorSession) {
  const user = await authRequest('/user', session.sessionToken);
  if (user.id !== session.uid || !Array.isArray(user.factors)) {
    if (user.id === session.uid && user.factors === undefined) return [];
    throw new OperatorError(503, 'AUTH_UNAVAILABLE');
  }
  return user.factors.filter((item: any) => item.factor_type === 'totp').map((item: unknown) => factor.parse(item));
}

export function clearSession(response: NextResponse) {
  for (const name of [ACCESS_COOKIE, REFRESH_COOKIE, 'token']) {
    response.cookies.set(name, '', { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict', path: '/', maxAge: 0, expires: new Date(0) });
  }
  return response;
}

export async function setSession(response: NextResponse, tokens: any, expectedUid?: string) {
  if (typeof tokens?.access_token !== 'string' || typeof tokens?.refresh_token !== 'string' || !tokens.refresh_token || /[\s;,]/.test(tokens.refresh_token)) {
    throw new OperatorError(503, 'AUTH_UNAVAILABLE');
  }
  const user = await verifiedUser(tokens.access_token);
  if (expectedUid && user.id !== expectedUid) throw new OperatorError(401, 'AUTH_INVALID');
  const remaining = Number(user.payload.exp) - Math.floor(Date.now() / 1000);
  const cookie = { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'strict' as const, path: '/' };
  response.cookies.set(ACCESS_COOKIE, tokens.access_token, { ...cookie, maxAge: Math.min(remaining, 3600) });
  response.cookies.set(REFRESH_COOKIE, tokens.refresh_token, { ...cookie, maxAge: 86400 });
  return response;
}

export async function verifyTotp(req: Request, session: OperatorSession) {
  const raw = await req.json().catch(() => { throw new OperatorError(400, 'INVALID_REQUEST'); });
  const parsed = codeInput.safeParse(raw);
  if (!parsed.success) throw new OperatorError(400, 'INVALID_REQUEST');
  const factors = await getFactors(session);
  if (!factors.some((item: z.infer<typeof factor>) => item.id === parsed.data.factorId)) throw new OperatorError(400, 'INVALID_REQUEST');
  const challenge = await authRequest(`/factors/${parsed.data.factorId}/challenge`, session.sessionToken, {});
  if (!z.string().uuid().safeParse(challenge.id).success) throw new OperatorError(503, 'AUTH_UNAVAILABLE');
  const tokens = await authRequest(`/factors/${parsed.data.factorId}/verify`, session.sessionToken, {
    challenge_id: challenge.id, code: parsed.data.code,
  });
  const verified = await verifiedUser(tokens.access_token);
  const amr = Array.isArray(verified.payload.amr) ? verified.payload.amr : [];
  const now = Math.floor(Date.now() / 1000);
  const recent = amr.some((entry) => entry?.method === 'totp' && typeof entry.timestamp === 'number' && entry.timestamp <= now + 60 && entry.timestamp >= now - 300);
  if (verified.id !== session.uid || verified.payload.aal !== 'aal2' || !recent) throw new OperatorError(403, 'AUTH_MFA_REQUIRED', 'MFA_REQUIRED');
  if (typeof verified.payload.session_id !== 'string' || !UUID.test(verified.payload.session_id) ||
      !session.sessionId || verified.payload.session_id !== session.sessionId) throw new OperatorError(401, 'AUTH_INVALID');
  if (typeof tokens.refresh_token !== 'string' || !tokens.refresh_token || /[\s;,]/.test(tokens.refresh_token)) {
    throw new OperatorError(503, 'AUTH_UNAVAILABLE');
  }
  return tokens;
}

export async function completeTotp(req: Request, session: OperatorSession, action: string) {
  const step = BigInt(Math.floor(Date.now() / 1000 / 30));
  if (!session.operatorId || !session.sessionId) throw new OperatorError(401, 'AUTH_INVALID');
  await checkTotpRateLimit(session.operatorId, step);
  let tokens: any;
  try {
    tokens = await verifyTotp(req, session);
  } catch (error) {
    if (session.operatorId) {
      const lockStatus = await recordTotpAttempt(session.operatorId, step, false);
      if (lockStatus === 'LOCKED') {
        await logAuditEvent(`${action}_FAIL`, session, { succeeded: false, locked: true }).catch(() => {});
        throw new OperatorError(429, 'ACCOUNT_LOCKED', 'ACCOUNT_LOCKED');
      }
    }
    if (error instanceof OperatorError && error.status === 400 &&
        !await logAuditEvent(`${action}_FAIL`, session, { succeeded: false })) {
      throw new OperatorError(503, 'AUDIT_UNAVAILABLE');
    }
    throw error;
  }
  const verifiedStep = BigInt(Math.floor(Date.now() / 30000));
  const result = await recordTotpAttempt(session.operatorId, verifiedStep, true, session.sessionId, action);
  if (result === 'LOCKED') throw new OperatorError(429, 'ACCOUNT_LOCKED');
  if (result === 'STEP_REUSED') throw new OperatorError(400, 'INVALID_CODE');
  if (result !== 'OK') throw new OperatorError(503, 'AUTH_UNAVAILABLE');
  const next = await authenticateOperator(new Request(new URL('/api/v2/operator/me', req.url), {
    headers: { authorization: `Bearer ${tokens.access_token}` },
  }));
  if (next.uid !== session.uid) throw new OperatorError(401, 'AUTH_INVALID');
  const response = NextResponse.json({ aal: 'aal2', operatorMfaOk: true, refreshToken: true }, { headers: noStore });
  return setSession(response, tokens, session.uid);
}
