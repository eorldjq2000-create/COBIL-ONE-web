import { describe, it, expect } from 'vitest';
import { isStepUpFresh, STEP_UP_MAX_AGE_SEC } from './stepUp';
import { evaluateAdminMfa } from './adminMfaPolicy';

describe('stepUp isStepUpFresh and policy integration', () => {
  const nowMs = 1700000000000;
  const nowSec = Math.floor(nowMs / 1000);

  it('verifies age boundary conditions', () => {
    expect(STEP_UP_MAX_AGE_SEC).toBe(300);

    // 299999ms ago -> ok
    const authTime299999 = (nowMs - 299999) / 1000;
    expect(isStepUpFresh({ authTime: authTime299999, mfa: { outcome: 'ok' } }, nowMs)).toBe(true);

    // 300000ms ago -> ok
    const authTime300000 = (nowMs - 300000) / 1000;
    expect(isStepUpFresh({ authTime: authTime300000, mfa: { outcome: 'ok' } }, nowMs)).toBe(true);

    // 300001ms ago -> rejected
    const authTime300001 = (nowMs - 300001) / 1000;
    expect(isStepUpFresh({ authTime: authTime300001, mfa: { outcome: 'ok' } }, nowMs)).toBe(false);

    // future 59.999s (-59999ms) -> ok
    const authTimeFut59999 = (nowMs + 59999) / 1000;
    expect(isStepUpFresh({ authTime: authTimeFut59999, mfa: { outcome: 'ok' } }, nowMs)).toBe(true);

    // future 60s (-60000ms) -> ok
    const authTimeFut60000 = (nowMs + 60000) / 1000;
    expect(isStepUpFresh({ authTime: authTimeFut60000, mfa: { outcome: 'ok' } }, nowMs)).toBe(true);

    // future 60.001s (-60001ms) -> rejected
    const authTimeFut60001 = (nowMs + 60001) / 1000;
    expect(isStepUpFresh({ authTime: authTimeFut60001, mfa: { outcome: 'ok' } }, nowMs)).toBe(false);
  });

  it('rejects missing or invalid authTime values', () => {
    expect(isStepUpFresh({ authTime: undefined, mfa: { outcome: 'ok' } }, nowMs)).toBe(false);
    expect(isStepUpFresh({ authTime: NaN, mfa: { outcome: 'ok' } }, nowMs)).toBe(false);
    expect(isStepUpFresh({ authTime: '1700000000' as any, mfa: { outcome: 'ok' } }, nowMs)).toBe(false);
  });

  it('rejects outcomes other than ok or missing mfa', () => {
    const validAuth = nowSec;
    expect(isStepUpFresh({ authTime: validAuth, mfa: { outcome: 'challenge' } }, nowMs)).toBe(false);
    expect(isStepUpFresh({ authTime: validAuth, mfa: { outcome: 'enroll' } }, nowMs)).toBe(false);
    expect(isStepUpFresh({ authTime: validAuth, mfa: { outcome: 'grace' } }, nowMs)).toBe(false);
    expect(isStepUpFresh({ authTime: validAuth, mfa: { outcome: 'not_configured' } }, nowMs)).toBe(false);
    expect(isStepUpFresh({ authTime: validAuth, mfa: undefined }, nowMs)).toBe(false);
  });

  it('integrates with evaluateAdminMfa: only enrolled and matched claim yields fresh step-up', () => {
    const authTime = nowSec;

    // 1. Enrolled + claim matches authTime -> ok
    const resOk = evaluateAdminMfa(
      { mfa_enabled: true },
      { auth_time: authTime, admin_mfa_auth_time: authTime },
      nowMs,
      true
    );
    expect(resOk.outcome).toBe('ok');
    expect(isStepUpFresh({ authTime, mfa: { outcome: resOk.outcome } }, nowMs)).toBe(true);

    // 2. Enrolled + claim mismatch -> challenge
    const resChallenge = evaluateAdminMfa(
      { mfa_enabled: true },
      { auth_time: authTime, admin_mfa_auth_time: authTime - 50 },
      nowMs,
      true
    );
    expect(resChallenge.outcome).toBe('challenge');
    expect(isStepUpFresh({ authTime, mfa: { outcome: resChallenge.outcome } }, nowMs)).toBe(false);

    // 3. Not enrolled, grace expired -> enroll
    const resEnroll = evaluateAdminMfa(
      { mfa_enabled: false, mfa_grace_started_at: new Date(nowMs - 1000 * 86400 * 10) },
      { auth_time: authTime },
      nowMs,
      true
    );
    expect(resEnroll.outcome).toBe('enroll');
    expect(isStepUpFresh({ authTime, mfa: { outcome: resEnroll.outcome } }, nowMs)).toBe(false);

    // 4. Not enrolled, within grace -> grace
    const resGrace = evaluateAdminMfa(
      { mfa_enabled: false, mfa_grace_started_at: new Date(nowMs) },
      { auth_time: authTime },
      nowMs,
      true
    );
    expect(resGrace.outcome).toBe('grace');
    expect(isStepUpFresh({ authTime, mfa: { outcome: resGrace.outcome } }, nowMs)).toBe(false);
  });
});
