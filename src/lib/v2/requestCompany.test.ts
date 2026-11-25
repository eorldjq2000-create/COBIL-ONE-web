import { describe, it, expect, afterEach } from 'vitest';
import { setRequestCompany, resolveCompanyHeader } from './requestCompany';

describe('requestCompany', () => {
  const U = '11111111-1111-4111-8111-111111111111';
  const V = '22222222-2222-4222-8222-222222222222';

  afterEach(() => {
    setRequestCompany(null);
  });

  it('C1: 저장 전 resolveCompanyHeader', () => {
    expect(resolveCompanyHeader('/api/v2/r/x', 'CO_A')).toBe('CO_A');
    expect(resolveCompanyHeader('/api/v2/r/x', null)).toBeNull();
  });

  it('C2: setRequestCompany 후 값 치환', () => {
    setRequestCompany({ id: U, code: 'CO_A' });
    expect(resolveCompanyHeader('/api/v2/r/x', null)).toBe(U);
    expect(resolveCompanyHeader('/api/v2/r/x', '')).toBe(U);
    expect(resolveCompanyHeader('/api/v2/r/x', 'CO_A')).toBe(U);
    expect(resolveCompanyHeader('/api/v2/r/x', U)).toBe(U);
    expect(resolveCompanyHeader('/api/v2/r/x', V)).toBe(V);
    expect(resolveCompanyHeader('/api/v2/r/x', 'OTHER_CODE')).toBe('OTHER_CODE');
  });

  it('C3: 제외 대상 경로는 저장 후에도 값 그대로 유지, /api/v2/members 는 제외 대상이 아님', () => {
    setRequestCompany({ id: U, code: 'CO_A' });
    const excluded = [
      '/api/v2/portal/orders',
      '/api/v2/onboarding/bootstrap',
      '/api/v2/invites/abc/accept',
      '/api/v2/me',
      '/api/v2/me?x=1',
      '/api/v2/files/upload/tok',
    ];
    for (const path of excluded) {
      expect(resolveCompanyHeader(path, 'CO_A')).toBe('CO_A');
      expect(resolveCompanyHeader(path, null)).toBeNull();
    }
    expect(resolveCompanyHeader('/api/v2/members', null)).toBe(U);
    expect(resolveCompanyHeader('/api/v2/members', 'CO_A')).toBe(U);
  });

  it('C4: /api/v2/ 로 시작하지 않으면 값 그대로 유지', () => {
    setRequestCompany({ id: U, code: 'CO_A' });
    expect(resolveCompanyHeader('/api/legacy/x', 'CO_A')).toBe('CO_A');
    expect(resolveCompanyHeader('/api/legacy/x', null)).toBeNull();
  });

  it('C5: setRequestCompany(null) 뒤에는 C1 과 같다', () => {
    setRequestCompany({ id: U, code: 'CO_A' });
    setRequestCompany(null);
    expect(resolveCompanyHeader('/api/v2/r/x', 'CO_A')).toBe('CO_A');
    expect(resolveCompanyHeader('/api/v2/r/x', null)).toBeNull();
  });

  it('C6: 회사 헤더가 필요한 라우트는 제외하지 않는다', () => {
    setRequestCompany({ id: U, code: 'CO_A' });
    const scoped = [
      '/api/v2/portal/invites',
      '/api/v2/portal/invites?party_id=p1',
      '/api/v2/portal/invites/abc/revoke',
      '/api/v2/portal/settings',
      '/api/v2/invites',
      '/api/v2/invites/abc/revoke',
      '/api/v2/me/flags',
      '/api/v2/me/license',
    ];
    for (const path of scoped) {
      expect(resolveCompanyHeader(path, null)).toBe(U);
      expect(resolveCompanyHeader(path, 'CO_A')).toBe(U);
    }
    const excluded = [
      '/api/v2/invites/accept',
      '/api/v2/portal/invites/accept',
      '/api/v2/portal/orders',
      '/api/v2/me',
      '/api/v2/me/session',
      '/api/v2/onboarding/company',
      '/api/v2/files/upload/tok',
    ];
    for (const path of excluded) {
      expect(resolveCompanyHeader(path, 'CO_A')).toBe('CO_A');
      expect(resolveCompanyHeader(path, null)).toBeNull();
    }
  });
});
