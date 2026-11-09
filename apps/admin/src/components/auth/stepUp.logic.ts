export type StepUpErrorCode =
  | 'EMPTY_PASSWORD'
  | 'REAUTH_FAILED'
  | 'INVALID_CODE'
  | 'LOCKED'
  | 'VERIFY_FAILED';

export function validateStepUpCode(raw: string): { ok: true; code: string } | { ok: false } {
  if (typeof raw !== 'string') return { ok: false };
  const trimmed = raw.trim();
  return /^\d{6}$/.test(trimmed) ? { ok: true, code: trimmed } : { ok: false };
}

export function stepUpMessage(code: StepUpErrorCode): string {
  switch (code) {
    case 'EMPTY_PASSWORD':
      return '비밀번호를 입력해 주세요.';
    case 'REAUTH_FAILED':
      return '비밀번호 재인증에 실패했습니다.';
    case 'INVALID_CODE':
      return '유효한 2차 인증 코드를 입력해 주세요.';
    case 'LOCKED':
      return '인증 시도 횟수를 초과했습니다. 잠시 후 다시 시도해 주세요.';
    case 'VERIFY_FAILED':
      return '2차 인증 확인에 실패했습니다.';
  }
}

export function isStepUpRequired(status: number, body: unknown): boolean {
  if (status !== 403) return false;
  if (typeof body !== 'object' || body === null) return false;
  const err = (body as { error?: unknown }).error;
  if (typeof err !== 'string') return false;
  return err.startsWith('STEP_UP_REQUIRED');
}

export async function runReauth(
  deps: {
    reauth(password: string): Promise<void>;
    refreshToken(): Promise<void>;
  },
  password: string
): Promise<{ ok: true } | { ok: false; code: 'EMPTY_PASSWORD' | 'REAUTH_FAILED' }> {
  if (typeof password !== 'string' || password.trim().length === 0) {
    return { ok: false, code: 'EMPTY_PASSWORD' };
  }
  try {
    await deps.reauth(password);
    await deps.refreshToken();
  } catch {
    return { ok: false, code: 'REAUTH_FAILED' };
  }
  return { ok: true };
}

export async function runVerify(
  deps: {
    verify(code: string): Promise<{ status: number; refreshToken: boolean; aal?: string; verifiedAt?: number }>;
    refreshToken(): Promise<void>;
  },
  code: string
): Promise<{ ok: true } | { ok: false; code: StepUpErrorCode }> {
  const valid = validateStepUpCode(code);
  if (!valid.ok) {
    return { ok: false, code: 'INVALID_CODE' };
  }
  let res: { status: number; refreshToken: boolean; aal?: string; verifiedAt?: number };
  try {
    res = await deps.verify(valid.code);
  } catch {
    return { ok: false, code: 'VERIFY_FAILED' };
  }

  if (res.status === 429) {
    return { ok: false, code: 'LOCKED' };
  }
  if (res.status === 400) {
    return { ok: false, code: 'INVALID_CODE' };
  }
  if (res.status !== 200) {
    return { ok: false, code: 'VERIFY_FAILED' };
  }

  if (res.aal !== 'aal2' || !Number.isFinite(res.verifiedAt) || Date.now() - res.verifiedAt! * 1000 < -60000 || Date.now() - res.verifiedAt! * 1000 > 300000) return { ok: false, code: 'VERIFY_FAILED' };
  try { if (res.refreshToken) await deps.refreshToken(); }
  catch { return { ok: false, code: 'VERIFY_FAILED' }; }
  return { ok: true };
}
