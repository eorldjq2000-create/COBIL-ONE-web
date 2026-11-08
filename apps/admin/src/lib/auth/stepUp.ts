import type { AdminSession } from './verifyAdmin';

export const STEP_UP_MAX_AGE_SEC = 300;

export function isStepUpFresh(
  session: Pick<AdminSession, 'authTime' | 'mfa' | 'aal'>,
  nowMs: number
): boolean {
  if (!session || session.aal !== 'aal2' || session.mfa?.outcome !== 'ok') {
    return false;
  }
  if (typeof session.authTime !== 'number' || !Number.isFinite(session.authTime)) {
    return false;
  }
  const age = nowMs - session.authTime * 1000;
  return age >= -60000 && age <= 300000;
}
