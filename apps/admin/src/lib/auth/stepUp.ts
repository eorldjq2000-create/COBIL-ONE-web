import type { AdminSession } from './verifyAdmin';

export const STEP_UP_MAX_AGE_SEC = 300;

export function isStepUpFresh(
  session: Pick<AdminSession, 'authTime' | 'mfa'>,
  nowMs: number
): boolean {
  // 공용 인증 입구가 서명된 AAL2에만 outcome=ok를 부여한다.
  if (!session || session.mfa?.outcome !== 'ok') {
    return false;
  }
  if (typeof session.authTime !== 'number' || !Number.isFinite(session.authTime)) {
    return false;
  }
  const age = nowMs - session.authTime * 1000;
  return age >= -60000 && age <= 300000;
}
