import { z } from 'zod';
import { getPool } from '@/server/db/pool';
import { formatErrorResponse } from '@/server/http/errors';
import { clearBrowserSession } from '@/server/auth/browserSessionCookie';
import { verifyAccessToken } from '@/server/auth/verifyAccessToken';
import { hashLocalPassword, verifyLocalPassword } from '@/server/auth/localAuthToken';
import { issueLicenseTicketCookie, licenseConsentsSchema } from '@/server/local/licenseSession';
import {
  handleLocalLogin,
  handleLocalSignup,
  handleSetPin,
  handleVerifyPin,
} from '@/server/auth/localAuthService';
import {
  handleRecoverAccount,
  handleUnlockAccount,
} from '@/server/auth/localAuthRecovery';

export const runtime = 'nodejs';

const pinField = z.string().regex(/^\d{6}$/);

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
  pin: pinField.optional(),
}).strict();

const updatePasswordSchema = z.object({
  action: z.literal('update_password'),
  current_password: z.string().min(1).max(4096),
  password: z.string().min(8).max(128),
}).strict();

const logoutSchema = z.object({ action: z.literal('logout') }).strict();
const licenseLoginSchema = z.object({
  action: z.literal('license_login'),
  consents: licenseConsentsSchema.optional(),
}).strict();
const setPinSchema = z.object({ action: z.literal('set_pin'), pin: pinField }).strict();
const verifyPinSchema = z.object({ action: z.literal('verify_pin'), pin: pinField }).strict();
const recoverAccountSchema = z.object({
  action: z.literal('recover_account'),
  email: z.string().trim().email().max(254),
  recovery_code: z.string().trim().min(8).max(64),
  new_password: z.string().min(8).max(128),
}).strict();
const unlockAccountSchema = z.object({
  action: z.literal('unlock_account'),
  target_account_id: z.uuid(),
}).strict();

const payloadSchema = z.discriminatedUnion('action', [
  signupSchema,
  loginSchema,
  logoutSchema,
  updatePasswordSchema,
  licenseLoginSchema,
  setPinSchema,
  verifyPinSchema,
  recoverAccountSchema,
  unlockAccountSchema,
]);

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
  if (data.action === 'logout') return clearBrowserSession(Response.json({ ok: true }), req);
  if (data.action === 'signup') return handleLocalSignup(req, data);
  if (data.action === 'login') return handleLocalLogin(req, data);
  if (data.action === 'recover_account') return handleRecoverAccount(data);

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
  if (data.action === 'set_pin') return handleSetPin(authUser.id, data.pin);
  if (data.action === 'verify_pin') return handleVerifyPin(req, authUser.id, data.pin);
  if (data.action === 'unlock_account') return handleUnlockAccount(authUser.id, data.target_account_id);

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
