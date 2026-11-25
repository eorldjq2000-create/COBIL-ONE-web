import { z } from 'zod';
import { getPool } from '@/server/db/pool';
import { formatErrorResponse } from '@/server/http/errors';
import { attachBrowserSession, clearBrowserSession } from '@/server/auth/browserSessionCookie';
import { verifyAccessToken } from '@/server/auth/verifyAccessToken';
import {
  hashLocalPassword,
  verifyLocalPassword,
  signLocalAccessToken,
} from '@/server/auth/localAuthToken';
import { issueLicenseTicketCookie, licenseConsentsSchema } from '@/server/local/licenseSession';

export const runtime = 'nodejs';

const signupSchema = z.object({
  action: z.literal('signup'),
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128),
  display_name: z.string().trim().max(100).optional(),
}).strict();

const loginSchema = z.object({
  action: z.literal('login'),
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(4096),
}).strict();

const updatePasswordSchema = z.object({
  action: z.literal('update_password'),
  current_password: z.string().min(1).max(4096),
  password: z.string().min(8).max(128),
}).strict();

const logoutSchema = z.object({ action: z.literal('logout') }).strict();
// 온보딩(라이선스 활성화) 뒤 티켓을 받는다. 약관 동의 기록은 Worker 로그인에 함께 보낸다.
const licenseLoginSchema = z.object({
  action: z.literal('license_login'),
  consents: licenseConsentsSchema.optional(),
}).strict();
const payloadSchema = z.discriminatedUnion('action', [
  signupSchema,
  loginSchema,
  logoutSchema,
  updatePasswordSchema,
  licenseLoginSchema,
]);

function buildSessionPayload(
  account: { id: string; email: string },
  signed: { token: string; expiresAt: number; expiresIn: number },
) {
  return {
    access_token: signed.token,
    token_type: 'bearer',
    expires_at: signed.expiresAt,
    expires_in: signed.expiresIn,
    refresh_token: '',
    user: {
      id: account.id,
      email: account.email,
      email_confirmed_at: new Date().toISOString(),
      app_metadata: { provider: 'local' },
      user_metadata: {},
    },
  };
}

export async function POST(req: Request): Promise<Response> {
  if (process.env.COBIL_LOCAL_MODE !== 'true') {
    return formatErrorResponse(404, 'NOT_FOUND', '로컬 인증 API가 비활성화되어 있습니다');
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return formatErrorResponse(400, 'INVALID_JSON', '올바른 JSON 요청이 아닙니다');
  }

  const parsed = payloadSchema.safeParse(body);
  if (!parsed.success) {
    return formatErrorResponse(400, 'VALIDATION_ERROR', '입력 형식이 올바르지 않습니다');
  }

  const data = parsed.data;
  if (data.action === 'logout') {
    return clearBrowserSession(Response.json({ ok: true }), req);
  }

  if (data.action === 'signup') {
    const email = data.email.toLowerCase();
    const passwordHash = hashLocalPassword(data.password);
    try {
      const res = await getPool().query<{ id: string; email: string }>(
        `INSERT INTO app.local_auth_account (email, password_hash, display_name)
         VALUES ($1, $2, $3) RETURNING id, email`,
        [email, passwordHash, data.display_name ?? null],
      );
      const account = res.rows[0];
      const signed = await signLocalAccessToken(account);
      const session = buildSessionPayload(account, signed);
      const authUser = { id: account.id, email: account.email, role: 'authenticated', payload: { exp: signed.expiresAt } };
      return attachBrowserSession(Response.json({ session }), req, signed.token, authUser);
    } catch (err) {
      if ((err as { code?: string })?.code === '23505') {
        return formatErrorResponse(409, 'USER_ALREADY_EXISTS', '이미 등록된 이메일 계정입니다');
      }
      return formatErrorResponse(500, 'LOCAL_SIGNUP_FAILED', '로컬 회원가입에 실패했습니다');
    }
  }

  if (data.action === 'login') {
    const email = data.email.toLowerCase();
    const res = await getPool().query<{ id: string; email: string; password_hash: string }>(
      'SELECT id, email, password_hash FROM app.local_auth_account WHERE email = $1 LIMIT 1',
      [email],
    );
    const account = res.rows[0];
    if (!account || !verifyLocalPassword(data.password, account.password_hash)) {
      return formatErrorResponse(401, 'INVALID_CREDENTIALS', '이메일 또는 비밀번호가 올바르지 않습니다');
    }
    const signed = await signLocalAccessToken({ id: account.id, email: account.email });
    const session = buildSessionPayload({ id: account.id, email: account.email }, signed);
    const authUser = { id: account.id, email: account.email, role: 'authenticated', payload: { exp: signed.expiresAt } };
    const response = attachBrowserSession(Response.json({ session }), req, signed.token, authUser);
    // 라이선스 서버가 안 되면 티켓 없이 로그인만 된다 — 쓰기는 licenseWriteGuard 가 막는다.
    const ticketCookie = await issueLicenseTicketCookie(req, account.id);
    if (ticketCookie) response.headers.append('Set-Cookie', ticketCookie);
    return response;
  }

  const authHeader = req.headers.get('authorization');
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return formatErrorResponse(401, 'UNAUTHORIZED', '인증 토큰이 누락되었습니다');
  }
  let authUser;
  try {
    authUser = await verifyAccessToken(authHeader.slice(7).trim());
  } catch {
    return formatErrorResponse(401, 'UNAUTHORIZED', '유효하지 않거나 만료된 토큰입니다');
  }

  if (data.action === 'license_login') {
    const ticketCookie = await issueLicenseTicketCookie(req, authUser.id, data.consents);
    const response = Response.json({ ok: true, licensed: ticketCookie !== null });
    if (ticketCookie) response.headers.append('Set-Cookie', ticketCookie);
    return response;
  }

  const found = await getPool().query<{ id: string; password_hash: string }>(
    'SELECT id, password_hash FROM app.local_auth_account WHERE id = $1::uuid LIMIT 1',
    [authUser.id],
  );
  const existing = found.rows[0];
  if (!existing || !verifyLocalPassword(data.current_password, existing.password_hash)) {
    return formatErrorResponse(401, 'INVALID_CREDENTIALS', '현재 비밀번호가 올바르지 않습니다');
  }
  const nextHash = hashLocalPassword(data.password);
  await getPool().query(
    'UPDATE app.local_auth_account SET password_hash = $2, updated_at = clock_timestamp() WHERE id = $1::uuid',
    [authUser.id, nextHash],
  );
  return Response.json({ ok: true });
}
