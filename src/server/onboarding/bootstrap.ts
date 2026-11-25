import { z } from 'zod';
import { verifyAccessToken } from '@/server/auth/verifyAccessToken';
import { getPool } from '@/server/db/pool';
import { safeFetch } from '@/server/outbound/send';
import { HttpError, formatErrorResponse } from '@/server/http/errors';
import { onboardingKeySchema } from './schema';

export interface OnboardingIdentity { id: string; email: string }
const verifiedUserSchema = z.object({ id: z.uuid(), email: z.email().max(254), email_confirmed_at: z.iso.datetime({ offset: true }) });

export async function requireOnboardingIdentity(req: Request): Promise<OnboardingIdentity> {
  const authorization = req.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) throw new HttpError(401, 'UNAUTHORIZED', '인증이 필요합니다');
  let actor;
  try { actor = await verifyAccessToken(authorization.slice(7).trim()); }
  catch { throw new HttpError(401, 'UNAUTHORIZED', '인증이 필요합니다'); }
  const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (process.env.COBIL_LOCAL_MODE === 'true' && !url?.trim()) {
    const res = await getPool().query<{ id: string; email: string }>(
      'SELECT id, email FROM app.local_auth_account WHERE id = $1::uuid LIMIT 1',
      [actor.id],
    );
    const row = res.rows[0];
    if (!row) throw new HttpError(401, 'UNAUTHORIZED', '로컬 계정을 확인할 수 없습니다');
    return { id: row.id, email: row.email };
  }
  if (!url || !key) throw new HttpError(503, 'AUTH_PROVIDER_UNAVAILABLE', '인증 상태를 확인할 수 없습니다');
  const endpoint = new URL(url);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
  if (endpoint.username || endpoint.password || endpoint.pathname !== '/' || endpoint.search || endpoint.hash ||
    !(endpoint.protocol === 'https:' && endpoint.hostname.endsWith('.supabase.co') || local && endpoint.protocol === 'http:')) {
    throw new HttpError(503, 'AUTH_PROVIDER_UNAVAILABLE', '인증 상태를 확인할 수 없습니다');
  }
  // JWT 사용자 메타데이터의 email_verified는 사용자가 바꿀 수 있어 신뢰하지 않는다.
  let response;
  try {
    response = await safeFetch(new URL('/auth/v1/user', endpoint), {
      headers: { Authorization: authorization, apikey: key }, cache: 'no-store', redirect: 'error',
      timeoutMs: 10000, signal: req.signal,
    });
  } catch { throw new HttpError(503, 'AUTH_PROVIDER_UNAVAILABLE', '인증 상태를 확인할 수 없습니다'); }
  if (!response.ok) throw new HttpError([401, 403].includes(response.status) ? 401 : 503,
    'AUTH_PROVIDER_UNAVAILABLE', '인증 상태를 확인할 수 없습니다');
  const user = verifiedUserSchema.safeParse(await response.json().catch(() => null));
  if (!user.success || user.data.id !== actor.id) throw new HttpError(403, 'EMAIL_VERIFICATION_REQUIRED', '이메일 확인이 필요합니다');
  return { id: user.data.id, email: user.data.email };
}

async function limitedJson(req: Request): Promise<unknown> {
  const reader = req.body?.getReader();
  if (!reader) throw new HttpError(400, 'INVALID_JSON', '입력값을 확인하세요');
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 16384) { await reader.cancel(); throw new HttpError(413, 'BODY_TOO_LARGE', '입력 크기를 확인하세요'); }
      chunks.push(value);
    }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch { throw new HttpError(400, 'INVALID_JSON', '입력값을 확인하세요'); }
  } finally { reader.releaseLock(); }
}

export function onboardingRoute<T>(schema: z.ZodType<T>, work: (input: T, identity: OnboardingIdentity, key: string) => Promise<unknown>) {
  return async (req: Request): Promise<Response> => {
    try {
      const identity = await requireOnboardingIdentity(req);
      const key = onboardingKeySchema.safeParse(req.headers.get('idempotency-key'));
      if (!key.success) throw new HttpError(400, 'IDEMPOTENCY_KEY_REQUIRED', '유효한 작업 키가 필요합니다');
      if (req.headers.has('x-branch-id') || req.headers.has('x-company-id')) throw new HttpError(400, 'VALIDATION_ERROR', '소속은 초대에서 확인합니다');
      if (new URL(req.url).search) throw new HttpError(400, 'VALIDATION_ERROR', '입력값을 확인하세요');
      const parsed = schema.safeParse(await limitedJson(req));
      if (!parsed.success) throw new HttpError(400, 'VALIDATION_ERROR', '입력값을 확인하세요');
      const result = await work(parsed.data, identity, key.data);
      return Response.json(result, { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
    } catch (error) {
      if (error instanceof HttpError) return formatErrorResponse(error.status, error.code, error.message);
      return formatErrorResponse(503, 'ONBOARDING_UNAVAILABLE', '가입 처리를 계속할 수 없습니다. 잠시 후 재시도하세요');
    }
  };
}
