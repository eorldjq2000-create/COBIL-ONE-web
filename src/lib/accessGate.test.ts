import { describe, it, expect } from 'vitest';
import { accessGate } from './mfaPolicy';

describe('accessGate', () => {
  it('1. 이메일 미인증 + 일반 경로 → EMAIL_NOT_VERIFIED 403', () => {
    const decoded = { email_verified: false, auth_time: 1711000000 };
    const user = { role: 'staff', rank: '사원', mfa_enabled: false };
    const result = accessGate(decoded, user, '/api/test');
    expect(result).toEqual({ error: 'EMAIL_NOT_VERIFIED', status: 403 });
  });

  it('2. 이메일 미인증 + /api/auth/session → 다음 단계로(이메일 관문 통과)', () => {
    const decoded = { email_verified: false, auth_time: 1711000000 };
    const user = { role: 'staff', rank: '사원', mfa_enabled: false };
    const result = accessGate(decoded, user, '/api/auth/session');
    expect(result).toBeNull();
  });

  it('3. 지점장(80) 미등록 + 일반 경로 → MFA_ENROLL_REQUIRED 403', () => {
    const decoded = { email_verified: true, auth_time: 1711000000 };
    const user = { role: 'staff', rank: '지점장', mfa_enabled: false };
    const result = accessGate(decoded, user, '/api/test');
    expect(result).toEqual({ error: 'MFA_ENROLL_REQUIRED', status: 403 });
  });

  it('4. 같은 사용자 + /api/auth/mfa/setup → null', () => {
    const decoded = { email_verified: true, auth_time: 1711000000 };
    const user = { role: 'staff', rank: '지점장', mfa_enabled: false };
    const result = accessGate(decoded, user, '/api/auth/mfa/setup');
    expect(result).toBeNull();
  });

  it('5. 부장(70) 미등록 → null', () => {
    const decoded = { email_verified: true, auth_time: 1711000000 };
    const user = { role: 'staff', rank: '부장', mfa_enabled: false };
    const result = accessGate(decoded, user, '/api/test');
    expect(result).toBeNull();
  });

  it('6. master 미등록 → 403', () => {
    const decoded = { email_verified: true, auth_time: 1711000000 };
    const user = { role: 'master', rank: '사원', mfa_enabled: false };
    const result = accessGate(decoded, user, '/api/test');
    expect(result).toEqual({ error: 'MFA_ENROLL_REQUIRED', status: 403 });
  });

  it('7. 등록 + mfa_auth_time===auth_time → null', () => {
    const decoded = {
      email_verified: true,
      auth_time: 1711000000,
      mfa_auth_time: 1711000000,
    };
    const user = { role: 'staff', rank: '지점장', mfa_enabled: true };
    const result = accessGate(decoded, user, '/api/test');
    expect(result).toBeNull();
  });

  it('8. 등록 + 불일치 → MFA_REQUIRED 401', () => {
    const decoded = {
      email_verified: true,
      auth_time: 1711000500,
      mfa_auth_time: 1711000000,
    };
    const user = { role: 'staff', rank: '지점장', mfa_enabled: true };
    const result = accessGate(decoded, user, '/api/test');
    expect(result).toEqual({ error: 'MFA_REQUIRED', status: 401 });
  });

  it('9. 이사(90) 미등록 → 403', () => {
    const decoded = { email_verified: true, auth_time: 1711000000 };
    const user = { role: 'staff', rank: '이사', mfa_enabled: false };
    const result = accessGate(decoded, user, '/api/test');
    expect(result).toEqual({ error: 'MFA_ENROLL_REQUIRED', status: 403 });
  });
});
