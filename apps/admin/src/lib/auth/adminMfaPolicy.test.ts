import { describe, it, expect } from 'vitest';
import {
  evaluateAdminMfa,
  ADMIN_MFA_GRACE_MS,
  ADMIN_MFA_CLAIM,
  ADMIN_MFA_GRACE_LOGINS,
} from './adminMfaPolicy';

describe('adminMfaPolicy evaluateAdminMfa', () => {
  const baseAuthTime = 1700000000;
  const baseNowMs = 1700000000 * 1000;

  it('1. 등록자: admin_mfa_auth_time === auth_time 일치 -> outcome: "ok"', () => {
    const adminData = { mfa_enabled: true };
    const token = {
      auth_time: baseAuthTime,
      [ADMIN_MFA_CLAIM]: baseAuthTime,
    };
    const result = evaluateAdminMfa(adminData, token, baseNowMs, true);
    expect(result.outcome).toBe('ok');
    expect(result.patch).toBeUndefined();
  });

  it('2. 등록자: admin_mfa_auth_time !== auth_time 불일치 (configured: true) -> outcome: "challenge"', () => {
    const adminData = { mfa_enabled: true };
    const token = {
      auth_time: baseAuthTime,
      [ADMIN_MFA_CLAIM]: baseAuthTime - 3600, // 이전 로그인 세션 클레임
    };
    const result = evaluateAdminMfa(adminData, token, baseNowMs, true);
    expect(result.outcome).toBe('challenge');
  });

  it('3. 등록자: 클레임 없음 (configured: true) -> outcome: "challenge"', () => {
    const adminData = { mfa_enabled: true };
    const token = {
      auth_time: baseAuthTime,
    };
    const result = evaluateAdminMfa(adminData, token, baseNowMs, true);
    expect(result.outcome).toBe('challenge');
  });

  it('4. 등록자: 불일치 + 미설정 (configured: false) -> outcome: "not_configured"', () => {
    const adminData = { mfa_enabled: true };
    const token = {
      auth_time: baseAuthTime,
    };
    const result = evaluateAdminMfa(adminData, token, baseNowMs, false);
    expect(result.outcome).toBe('not_configured');
  });

  it('5. 미등록: 첫 호출 (mfa_grace_started_at 없음) -> outcome: "grace" + patch 생성', () => {
    const adminData = { mfa_enabled: false };
    const token = { auth_time: baseAuthTime };
    const result = evaluateAdminMfa(adminData, token, baseNowMs, true);

    expect(result.outcome).toBe('grace');
    expect(result.patch).toBeDefined();
    expect(result.patch?.mfa_grace_logins).toBe(1);
    expect(result.patch?.mfa_grace_last_auth_time).toBe(baseAuthTime);
    expect(result.patch?.mfa_grace_started_at).toBeInstanceOf(Date);
    expect(result.grace?.msLeft).toBe(ADMIN_MFA_GRACE_MS);
    expect(result.grace?.loginsLeft).toBe(ADMIN_MFA_GRACE_LOGINS - 1);
  });

  it('6. 미등록: 같은 auth_time 재호출 -> 계수 안 늘어남 + patch 없음', () => {
    const adminData = {
      mfa_enabled: false,
      mfa_grace_started_at: new Date(baseNowMs - 10000),
      mfa_grace_logins: 1,
      mfa_grace_last_auth_time: baseAuthTime,
    };
    const token = { auth_time: baseAuthTime };
    const result = evaluateAdminMfa(adminData, token, baseNowMs, true);

    expect(result.outcome).toBe('grace');
    expect(result.patch).toBeUndefined(); // no patch
    expect(result.grace?.loginsLeft).toBe(ADMIN_MFA_GRACE_LOGINS - 1);
  });

  it('7. 미등록: 3회째 로그인 -> outcome: "grace" (마지막 허용 로그인)', () => {
    const adminData = {
      mfa_enabled: false,
      mfa_grace_started_at: new Date(baseNowMs - 3600000),
      mfa_grace_logins: 2,
      mfa_grace_last_auth_time: baseAuthTime - 1000,
    };
    const token = { auth_time: baseAuthTime };
    const result = evaluateAdminMfa(adminData, token, baseNowMs, true);

    expect(result.outcome).toBe('grace');
    expect(result.patch?.mfa_grace_logins).toBe(3);
    expect(result.grace?.loginsLeft).toBe(0);
  });

  it('8. 미등록: 4회째 로그인 -> outcome: "enroll" (유예 횟수 만료 차단)', () => {
    const adminData = {
      mfa_enabled: false,
      mfa_grace_started_at: new Date(baseNowMs - 3600000),
      mfa_grace_logins: 3,
      mfa_grace_last_auth_time: baseAuthTime - 1000,
    };
    const token = { auth_time: baseAuthTime };
    const result = evaluateAdminMfa(adminData, token, baseNowMs, true);

    expect(result.outcome).toBe('enroll');
    expect(result.patch?.mfa_grace_logins).toBe(4);
  });

  it('9. 미등록: 71시간 59분 경과 -> outcome: "grace" (시간 유예 이내)', () => {
    const elapsed71h59m = (71 * 3600 + 59 * 60) * 1000;
    const adminData = {
      mfa_enabled: false,
      mfa_grace_started_at: new Date(baseNowMs - elapsed71h59m),
      mfa_grace_logins: 1,
      mfa_grace_last_auth_time: baseAuthTime,
    };
    const token = { auth_time: baseAuthTime };
    const result = evaluateAdminMfa(adminData, token, baseNowMs, true);

    expect(result.outcome).toBe('grace');
    expect(result.grace?.msLeft).toBe(60 * 1000);
  });

  it('10. 미등록: 72시간 1초 경과 -> outcome: "enroll" (시간 유예 만료 차단)', () => {
    const elapsed72h1s = 72 * 3600 * 1000 + 1000;
    const adminData = {
      mfa_enabled: false,
      mfa_grace_started_at: new Date(baseNowMs - elapsed72h1s),
      mfa_grace_logins: 1,
      mfa_grace_last_auth_time: baseAuthTime,
    };
    const token = { auth_time: baseAuthTime };
    const result = evaluateAdminMfa(adminData, token, baseNowMs, true);

    expect(result.outcome).toBe('enroll');
  });

  it('11. 미등록 + 미설정 (configured: false) 이어도 유예 기간 안이면 outcome: "grace"', () => {
    const adminData = {
      mfa_enabled: false,
      mfa_grace_started_at: new Date(baseNowMs - 1000),
      mfa_grace_logins: 1,
      mfa_grace_last_auth_time: baseAuthTime,
    };
    const token = { auth_time: baseAuthTime };
    const result = evaluateAdminMfa(adminData, token, baseNowMs, false);

    expect(result.outcome).toBe('grace');
  });

  it('12. auth_time 이 숫자가 아님 (문자열 등) -> 실패 폐쇄 (등록자는 challenge, 미등록자는 enroll)', () => {
    const enrolledAdmin = { mfa_enabled: true };
    const unEnrolledAdmin = { mfa_enabled: false };
    const invalidToken = { auth_time: 'not-a-number' as any };

    expect(evaluateAdminMfa(enrolledAdmin, invalidToken, baseNowMs).outcome).toBe('challenge');
    expect(evaluateAdminMfa(unEnrolledAdmin, invalidToken, baseNowMs).outcome).toBe('enroll');
  });

  it('13. 클레임은 있는데 mfa_enabled 가 false 면 미등록 취급되어 유예 판정 수행', () => {
    const adminData = {
      mfa_enabled: false,
      mfa_grace_started_at: new Date(baseNowMs - 5000),
      mfa_grace_logins: 1,
      mfa_grace_last_auth_time: baseAuthTime,
    };
    const tokenWithClaim = {
      auth_time: baseAuthTime,
      [ADMIN_MFA_CLAIM]: baseAuthTime,
    };
    const result = evaluateAdminMfa(adminData, tokenWithClaim, baseNowMs, true);
    expect(result.outcome).toBe('grace');
  });
});
