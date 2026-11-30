import { getPool } from '@/server/db/pool';
import { formatErrorResponse } from '@/server/http/errors';
import { attachBrowserSession } from '@/server/auth/browserSessionCookie';
import {
  generateRecoveryCode,
  hashLocalPassword,
  verifyLocalPassword,
  signLocalAccessToken,
} from '@/server/auth/localAuthToken';
import { issueLicenseTicketCookie } from '@/server/local/licenseSession';

const MAX_PIN_FAILURES = 5;

function buildLocalSessionPayload(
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
      id: account.id, email: account.email, email_confirmed_at: new Date().toISOString(),
      app_metadata: { provider: 'local' }, user_metadata: {},
    },
  };
}

async function issueSignedResponse(
  req: Request,
  account: { id: string; email: string },
  aal: 'aal1' | 'aal2',
  extra: Record<string, unknown> = {},
): Promise<Response> {
  const signed = await signLocalAccessToken(account, { aal });
  const session = buildLocalSessionPayload(account, signed);
  const authUser = { id: account.id, email: account.email, role: 'authenticated', payload: { exp: signed.expiresAt } };
  return attachBrowserSession(Response.json({ session, ...extra }), req, signed.token, authUser);
}

export async function handleLocalSignup(
  req: Request,
  data: { email: string; password: string; display_name?: string },
): Promise<Response> {
  const pool = getPool();
  const countRes = await pool.query<{ cnt: number }>('SELECT COUNT(*)::int AS cnt FROM app.local_auth_account');
  if ((countRes.rows[0]?.cnt ?? 0) > 0) {
    return formatErrorResponse(403, 'SIGNUP_CLOSED', '이미 초기 계정이 등록되어 있습니다. 설정에서 라이선스 좌석을 추가하세요.');
  }
  const email = data.email.toLowerCase();
  const passwordHash = hashLocalPassword(data.password);
  const recoveryCode = generateRecoveryCode();
  const recoveryHash = hashLocalPassword(recoveryCode);
  try {
    const res = await pool.query<{ id: string; email: string }>(
      `INSERT INTO app.local_auth_account (email, password_hash, display_name, recovery_code_hash, is_owner)
       VALUES ($1, $2, $3, $4, true) RETURNING id, email`,
      [email, passwordHash, data.display_name ?? null, recoveryHash],
    );
    return issueSignedResponse(req, res.rows[0], 'aal2', { recovery_code: recoveryCode });
  } catch (err) {
    if ((err as { code?: string })?.code === '23505') {
      return formatErrorResponse(409, 'USER_ALREADY_EXISTS', '이미 등록된 이메일 계정입니다');
    }
    return formatErrorResponse(500, 'LOCAL_SIGNUP_FAILED', '로컬 회원가입에 실패했습니다');
  }
}

async function recordPinFailure(accountId: string, prevAttempts: number): Promise<Response> {
  const nextAttempts = prevAttempts + 1;
  const shouldLock = nextAttempts >= MAX_PIN_FAILURES;
  await getPool().query(
    `UPDATE app.local_auth_account
     SET pin_failed_attempts = $2, is_locked = $3,
         locked_at = CASE WHEN $3 THEN clock_timestamp() ELSE locked_at END,
         updated_at = clock_timestamp()
     WHERE id = $1::uuid`,
    [accountId, nextAttempts, shouldLock],
  );
  if (shouldLock) {
    return formatErrorResponse(423, 'ACCOUNT_LOCKED', 'PIN 5회 오류로 좌석이 잠겼습니다. 관리자 잠금 해제 또는 복구 코드를 사용하세요.');
  }
  return formatErrorResponse(401, 'INVALID_PIN', `PIN이 올바르지 않습니다 (${nextAttempts}/${MAX_PIN_FAILURES})`);
}

export async function handleLocalLogin(
  req: Request,
  data: { email: string; password: string; pin?: string },
): Promise<Response> {
  const email = data.email.toLowerCase();
  const res = await getPool().query<{
    id: string; email: string; password_hash: string;
    pin_hash?: string | null; pin_failed_attempts?: number; is_locked?: boolean; is_suspended?: boolean;
  }>(
    `SELECT id, email, password_hash, pin_hash, pin_failed_attempts, is_locked, is_suspended
     FROM app.local_auth_account WHERE email = $1 LIMIT 1`,
    [email],
  );
  const account = res.rows[0];
  if (!account || !verifyLocalPassword(data.password, account.password_hash)) {
    return formatErrorResponse(401, 'INVALID_CREDENTIALS', '이메일 또는 비밀번호가 올바르지 않습니다');
  }
  if (account.is_suspended) return formatErrorResponse(403, 'ACCOUNT_SUSPENDED', '정지된 좌석 계정입니다');
  if (account.is_locked) return formatErrorResponse(423, 'ACCOUNT_LOCKED', '잠긴 좌석 계정입니다');

  let aal: 'aal1' | 'aal2' = 'aal2';
  let pinRequired = false;
  if (account.pin_hash) {
    if (!data.pin) {
      aal = 'aal1';
      pinRequired = true;
    } else if (!verifyLocalPassword(data.pin, account.pin_hash)) {
      return recordPinFailure(account.id, account.pin_failed_attempts ?? 0);
    } else if ((account.pin_failed_attempts ?? 0) > 0) {
      await getPool().query(
        'UPDATE app.local_auth_account SET pin_failed_attempts = 0, updated_at = clock_timestamp() WHERE id = $1::uuid',
        [account.id],
      );
    }
  }

  const response = await issueSignedResponse(
    req,
    { id: account.id, email: account.email },
    aal,
    pinRequired ? { pin_required: true } : {},
  );
  const ticketCookie = await issueLicenseTicketCookie(req, account.id);
  if (ticketCookie) response.headers.append('Set-Cookie', ticketCookie);
  return response;
}

export async function handleSetPin(userId: string, pin: string): Promise<Response> {
  const pinHash = hashLocalPassword(pin);
  await getPool().query(
    'UPDATE app.local_auth_account SET pin_hash = $2, pin_failed_attempts = 0, updated_at = clock_timestamp() WHERE id = $1::uuid',
    [userId, pinHash],
  );
  return Response.json({ ok: true });
}

export async function handleVerifyPin(req: Request, userId: string, pin: string): Promise<Response> {
  const res = await getPool().query<{
    id: string; email: string; pin_hash: string | null;
    pin_failed_attempts: number; is_locked: boolean; is_suspended: boolean;
  }>(
    `SELECT id, email, pin_hash, pin_failed_attempts, is_locked, is_suspended
     FROM app.local_auth_account WHERE id = $1::uuid LIMIT 1`,
    [userId],
  );
  const account = res.rows[0];
  if (!account) return formatErrorResponse(404, 'NOT_FOUND', '계정을 찾을 수 없습니다');
  if (account.is_suspended) return formatErrorResponse(403, 'ACCOUNT_SUSPENDED', '정지된 좌석 계정입니다');
  if (account.is_locked) return formatErrorResponse(423, 'ACCOUNT_LOCKED', '잠긴 좌석 계정입니다');
  if (!account.pin_hash) return formatErrorResponse(400, 'PIN_NOT_SET', '6자리 PIN이 설정되지 않았습니다');
  if (!verifyLocalPassword(pin, account.pin_hash)) {
    return recordPinFailure(account.id, account.pin_failed_attempts ?? 0);
  }
  await getPool().query(
    'UPDATE app.local_auth_account SET pin_failed_attempts = 0, updated_at = clock_timestamp() WHERE id = $1::uuid',
    [account.id],
  );
  return issueSignedResponse(req, { id: account.id, email: account.email }, 'aal2', { ok: true });
}
