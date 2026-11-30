import { getPool } from '@/server/db/pool';
import { formatErrorResponse } from '@/server/http/errors';
import {
  generateRecoveryCode,
  hashLocalPassword,
  verifyLocalPassword,
} from '@/server/auth/localAuthToken';

export async function handleRecoverAccount(
  data: { email: string; recovery_code: string; new_password: string },
): Promise<Response> {
  const email = data.email.toLowerCase();
  const res = await getPool().query<{ id: string; recovery_code_hash: string | null; is_suspended: boolean }>(
    'SELECT id, recovery_code_hash, is_suspended FROM app.local_auth_account WHERE email = $1 LIMIT 1',
    [email],
  );
  const account = res.rows[0];
  if (!account?.recovery_code_hash || !verifyLocalPassword(data.recovery_code.trim().toUpperCase(), account.recovery_code_hash)) {
    return formatErrorResponse(401, 'INVALID_RECOVERY_CODE', '복구 코드 또는 이메일이 올바르지 않습니다');
  }
  if (account.is_suspended) return formatErrorResponse(403, 'ACCOUNT_SUSPENDED', '정지된 좌석 계정입니다');
  const nextCode = generateRecoveryCode();
  const nextRecoveryHash = hashLocalPassword(nextCode);
  const nextPasswordHash = hashLocalPassword(data.new_password);
  await getPool().query(
    `UPDATE app.local_auth_account
     SET password_hash = $2, recovery_code_hash = $3, is_locked = false, pin_failed_attempts = 0,
         locked_at = NULL, updated_at = clock_timestamp()
     WHERE id = $1::uuid`,
    [account.id, nextPasswordHash, nextRecoveryHash],
  );
  return Response.json({ ok: true, recovery_code: nextCode });
}

export async function handleUnlockAccount(actorUserId: string, targetAccountId: string): Promise<Response> {
  if (targetAccountId === actorUserId) {
    return formatErrorResponse(403, 'CANNOT_UNLOCK_SELF', '본인 계정의 잠금은 직접 해제할 수 없습니다');
  }
  const res = await getPool().query<{ id: string; is_owner: boolean }>(
    'SELECT id, is_owner FROM app.local_auth_account WHERE id = $1::uuid LIMIT 1',
    [targetAccountId],
  );
  const target = res.rows[0];
  if (!target) return formatErrorResponse(404, 'NOT_FOUND', '대상 계정을 찾을 수 없습니다');
  if (target.is_owner) {
    return formatErrorResponse(403, 'CANNOT_UNLOCK_OWNER_SEAT', '대표 라이선스 좌석은 위임 권한으로 해제할 수 없습니다');
  }
  await getPool().query(
    `UPDATE app.local_auth_account
     SET is_locked = false, pin_failed_attempts = 0, locked_at = NULL, updated_at = clock_timestamp()
     WHERE id = $1::uuid`,
    [target.id],
  );
  return Response.json({ ok: true, unlocked_account_id: target.id });
}
