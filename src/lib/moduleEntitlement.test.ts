import { describe, it, expect, vi, beforeEach } from 'vitest';
import { checkModuleEntitlement } from './moduleEntitlement';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: mocks.getAdminDb,
}));

describe('checkModuleEntitlement', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('admin 역할이면 DB 조회 없이 즉시 허용된다', async () => {
    const result = await checkModuleEntitlement('COMP1', 'sales', 'admin');
    expect(result).toEqual({ allowed: true });
    expect(mocks.getAdminDb).not.toHaveBeenCalled();
  });

  it('회사 문서가 존재하지 않으면 거부된다', async () => {
    const getDocMock = vi.fn().mockResolvedValue({ exists: false });
    const docMock = vi.fn().mockReturnValue({ get: getDocMock });
    const collectionMock = vi.fn().mockReturnValue({ doc: docMock });
    mocks.getAdminDb.mockReturnValue({ collection: collectionMock });

    const result = await checkModuleEntitlement('NON_EXISTENT', 'sales');
    expect(result).toEqual({ allowed: false, reason: 'Company not found' });
    expect(collectionMock).toHaveBeenCalledWith('Companies');
    expect(docMock).toHaveBeenCalledWith('NON_EXISTENT');
  });

  it('subscriptionStatus가 TRIAL이고 trial_ends_at이 미래면 허용된다', async () => {
    const getDocMock = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({
        subscriptionStatus: 'TRIAL',
        trial_ends_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      }),
    });
    mocks.getAdminDb.mockReturnValue({
      collection: () => ({ doc: () => ({ get: getDocMock }) }),
    });

    const result = await checkModuleEntitlement('COMP1', 'sales');
    expect(result).toEqual({ allowed: true });
  });

  it('subscriptionStatus가 없거나 빈 값이어도 생성일 기준 14일 이내(체험 기간)면 허용된다', async () => {
    const getDocMock = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({
        subscriptionStatus: undefined,
        created_at: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
      }),
    });
    mocks.getAdminDb.mockReturnValue({
      collection: () => ({ doc: () => ({ get: getDocMock }) }),
    });

    const result = await checkModuleEntitlement('COMP1', 'sales');
    expect(result).toEqual({ allowed: true });
  });

  it('subscriptionStatus가 TRIAL이지만 trial_ends_at이 과거면 거부된다', async () => {
    const getDocMock = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({
        subscriptionStatus: 'TRIAL',
        trial_ends_at: new Date(Date.now() - 1000).toISOString(),
      }),
    });
    mocks.getAdminDb.mockReturnValue({
      collection: () => ({ doc: () => ({ get: getDocMock }) }),
    });

    const result = await checkModuleEntitlement('COMP1', 'sales');
    expect(result).toEqual({ allowed: false, reason: "Module 'sales' is not subscribed" });
  });

  it('subscriptionStatus가 FREE이고 생성일 기준 14일이 경과한 체험 만료 회사면 거부된다', async () => {
    const getDocMock = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({
        subscriptionStatus: 'FREE',
        created_at: new Date(Date.now() - 15 * 24 * 60 * 60 * 1000),
      }),
    });
    mocks.getAdminDb.mockReturnValue({
      collection: () => ({ doc: () => ({ get: getDocMock }) }),
    });

    const result = await checkModuleEntitlement('COMP1', 'sales');
    expect(result).toEqual({ allowed: false, reason: "Module 'sales' is not subscribed" });
  });

  it('해당 모듈 status가 ACTIVE 또는 TRIAL이면 허용된다', async () => {
    const getDocMock = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({
        subscriptionStatus: 'ACTIVE',
        activeModules: {
          sales: { status: 'ACTIVE' },
          finance: { status: 'TRIAL' },
        },
      }),
    });
    mocks.getAdminDb.mockReturnValue({
      collection: () => ({ doc: () => ({ get: getDocMock }) }),
    });

    const result1 = await checkModuleEntitlement('COMP1', 'sales');
    expect(result1).toEqual({ allowed: true });

    const result2 = await checkModuleEntitlement('COMP1', 'finance');
    expect(result2).toEqual({ allowed: true });
  });

  it('해당 모듈 status가 EXPIRED 또는 CANCELLED 등 그 외 값 반응 시 거부된다', async () => {
    const getDocMock = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({
        subscriptionStatus: 'ACTIVE',
        activeModules: {
          sales: { status: 'EXPIRED' },
        },
      }),
    });
    mocks.getAdminDb.mockReturnValue({
      collection: () => ({ doc: () => ({ get: getDocMock }) }),
    });

    const result = await checkModuleEntitlement('COMP1', 'sales');
    expect(result).toEqual({ allowed: false, reason: "Module 'sales' is not subscribed" });
  });

  it('activeModules 자체가 존재하지 않으면 거부된다', async () => {
    const getDocMock = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({
        subscriptionStatus: 'ACTIVE',
      }),
    });
    mocks.getAdminDb.mockReturnValue({
      collection: () => ({ doc: () => ({ get: getDocMock }) }),
    });

    const result = await checkModuleEntitlement('COMP1', 'sales');
    expect(result).toEqual({ allowed: false, reason: "Module 'sales' is not subscribed" });
  });

  it('다른 모듈만 ACTIVE 상태일 때 요청한 모듈은 거부된다 (모듈 간 격리)', async () => {
    const getDocMock = vi.fn().mockResolvedValue({
      exists: true,
      data: () => ({
        subscriptionStatus: 'ACTIVE',
        activeModules: {
          finance: { status: 'ACTIVE' },
        },
      }),
    });
    mocks.getAdminDb.mockReturnValue({
      collection: () => ({ doc: () => ({ get: getDocMock }) }),
    });

    const result = await checkModuleEntitlement('COMP1', 'sales');
    expect(result).toEqual({ allowed: false, reason: "Module 'sales' is not subscribed" });
  });
});
