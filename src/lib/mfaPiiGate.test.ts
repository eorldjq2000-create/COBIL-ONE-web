import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  fetchPermissionContext: vi.fn(),
  evaluateEffectivePermission: vi.fn(),
}));

vi.mock('@/utils/permissions/serverPermissions', async () => {
  const actual = await vi.importActual<typeof import('@/utils/permissions/serverPermissions')>(
    '@/utils/permissions/serverPermissions'
  );
  return {
    ...actual,
    fetchPermissionContext: mocks.fetchPermissionContext,
    evaluateEffectivePermission: mocks.evaluateEffectivePermission,
  };
});

import { piiMfaGate } from './mfaPiiGate';

describe('piiMfaGate server enforcement tests', () => {
  const fakeDb = {} as FirebaseFirestore.Firestore;

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('1. 사원(가중치 80 미만), 미등록, 매트릭스로 canViewHR 허용 → 403 MFA_ENROLL_REQUIRED', async () => {
    mocks.fetchPermissionContext.mockResolvedValue({
      userData: { role: 'staff', rank: '사원', company_code: 'COMP_A', mfa_enabled: false },
    });
    mocks.evaluateEffectivePermission.mockImplementation((_ctx, key) => {
      if (key === 'canViewHR') return { allowed: true, source: 'rank_matrix' };
      return { allowed: false, source: 'rank_matrix' };
    });

    const res = await piiMfaGate(
      'u1',
      { company_code: 'COMP_A', role: 'staff', rank: '사원', mfa_enabled: false },
      '/api/hr/list',
      fakeDb
    );
    expect(res).toEqual({ error: 'MFA_ENROLL_REQUIRED', status: 403 });
    expect(mocks.fetchPermissionContext).toHaveBeenCalledTimes(1);
  });

  it('2. 사원, 미등록, custom_permissions.canViewAllPayroll true → 403', async () => {
    mocks.fetchPermissionContext.mockResolvedValue({
      userData: {
        role: 'staff',
        rank: '사원',
        company_code: 'COMP_A',
        mfa_enabled: false,
        custom_permissions: { canViewAllPayroll: true },
      },
    });
    mocks.evaluateEffectivePermission.mockReturnValue({ allowed: false, source: 'rank_matrix' });

    const res = await piiMfaGate(
      'u1',
      { company_code: 'COMP_A', role: 'staff', rank: '사원', mfa_enabled: false },
      '/api/payroll',
      fakeDb
    );
    expect(res).toEqual({ error: 'MFA_ENROLL_REQUIRED', status: 403 });
    expect(mocks.fetchPermissionContext).toHaveBeenCalledTimes(1);
  });

  it('3. 사원, 미등록, PII 권한 전무(canViewSales 만) → null', async () => {
    mocks.fetchPermissionContext.mockResolvedValue({
      userData: {
        role: 'staff',
        rank: '사원',
        company_code: 'COMP_A',
        mfa_enabled: false,
        custom_permissions: { canViewSales: true },
      },
    });
    mocks.evaluateEffectivePermission.mockImplementation((_ctx, key) => {
      if (key === 'canViewSales') return { allowed: true, source: 'rank_matrix' };
      return { allowed: false, source: 'rank_matrix' };
    });

    const res = await piiMfaGate(
      'u1',
      { company_code: 'COMP_A', role: 'staff', rank: '사원', mfa_enabled: false },
      '/api/sales',
      fakeDb
    );
    expect(res).toBeNull();
    expect(mocks.fetchPermissionContext).toHaveBeenCalledTimes(1);
  });

  it('4. 사원, 등록 완료(mfa_enabled true), canViewHR → null 그리고 fetchPermissionContext 호출 0회', async () => {
    const res = await piiMfaGate(
      'u1',
      { company_code: 'COMP_A', role: 'staff', rank: '사원', mfa_enabled: true },
      '/api/hr/list',
      fakeDb
    );
    expect(res).toBeNull();
    expect(mocks.fetchPermissionContext).toHaveBeenCalledTimes(0);
  });

  it('5. 지점장(이미 의무) 미등록 → null, 조회 0회(accessGate 몫)', async () => {
    const res = await piiMfaGate(
      'u1',
      { company_code: 'COMP_A', role: 'staff', rank: '지점장', mfa_enabled: false },
      '/api/hr/list',
      fakeDb
    );
    expect(res).toBeNull();
    expect(mocks.fetchPermissionContext).toHaveBeenCalledTimes(0);
  });

  it('6. 경로 /api/auth/mfa/setup → null, 조회 0회', async () => {
    const res = await piiMfaGate(
      'u1',
      { company_code: 'COMP_A', role: 'staff', rank: '사원', mfa_enabled: false },
      '/api/auth/mfa/setup',
      fakeDb
    );
    expect(res).toBeNull();
    expect(mocks.fetchPermissionContext).toHaveBeenCalledTimes(0);
  });

  it('7. fetchPermissionContext throw → 503', async () => {
    mocks.fetchPermissionContext.mockRejectedValue(new Error('DB failure'));

    const res = await piiMfaGate(
      'u1',
      { company_code: 'COMP_A', role: 'staff', rank: '사원', mfa_enabled: false },
      '/api/hr/list',
      fakeDb
    );
    expect(res).toEqual({
      error: '일시적 장애입니다. 잠시 후 다시 시도해 주세요.',
      status: 503,
    });
    expect(mocks.fetchPermissionContext).toHaveBeenCalledTimes(1);
  });

  it('8. custom_permissions.canManageSettings 가 문자열 "true"(불리언 아님) → null (엄격 opt-in)', async () => {
    mocks.fetchPermissionContext.mockResolvedValue({
      userData: {
        role: 'staff',
        rank: '사원',
        company_code: 'COMP_A',
        mfa_enabled: false,
        custom_permissions: { canManageSettings: 'true' as any },
      },
    });
    mocks.evaluateEffectivePermission.mockReturnValue({ allowed: false, source: 'rank_matrix' });

    const res = await piiMfaGate(
      'u1',
      { company_code: 'COMP_A', role: 'staff', rank: '사원', mfa_enabled: false },
      '/api/settings',
      fakeDb
    );
    expect(res).toBeNull();
    expect(mocks.fetchPermissionContext).toHaveBeenCalledTimes(1);
  });

  it('9. company_code 없음 → null, 조회 0회', async () => {
    const res = await piiMfaGate(
      'u1',
      { role: 'staff', rank: '사원', mfa_enabled: false },
      '/api/hr/list',
      fakeDb
    );
    expect(res).toBeNull();
    expect(mocks.fetchPermissionContext).toHaveBeenCalledTimes(0);
  });
});
