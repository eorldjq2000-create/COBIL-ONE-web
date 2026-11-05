import { describe, it, expect, beforeEach } from 'vitest';
import { syncAddonsWithFlatRateProvider } from './flatRateSync';
import { MockFlatRateProvider } from '@/lib/finance/taxInvoice/flatRateMockProvider';

describe('syncAddonsWithFlatRateProvider (ADDON-1 §3)', () => {
  let mockProvider: MockFlatRateProvider;
  let storedData: Record<string, any>;
  let updatedFields: Record<string, any>;

  const mockDb = {
    collection: () => ({
      doc: () => ({
        get: async () => ({
          exists: true,
          data: () => storedData,
        }),
        update: async (fields: Record<string, any>) => {
          updatedFields = { ...updatedFields, ...fields };
        },
      }),
    }),
  };

  beforeEach(() => {
    mockProvider = new MockFlatRateProvider();
    storedData = {
      business_number: '220-81-62517',
      activeModules: {},
    };
    updatedFields = {};
  });

  it('홈택스 옵션 신규 가입 시 팝빌 정액제 등록 호출 및 SYNCED 기록', async () => {
    const res = await syncAddonsWithFlatRateProvider({
      db: mockDb,
      company_code: 'COMP_1',
      activeModules: { addon_hometax: { status: 'ACTIVE' } },
      previousModules: {},
      provider: mockProvider,
    });

    expect(res.success).toBe(true);
    expect(res.hometaxSynced).toBe(true);
    expect(mockProvider.calls).toHaveLength(1);
    expect(mockProvider.calls[0].method).toBe('applyHometaxFlatRate');
    expect(mockProvider.calls[0].corpNum).toBe('2208162517');
    expect(updatedFields['activeModules.addon_hometax.sync_status']).toBe('SYNCED');
  });

  it('팝빌 정액제 등록 실패 시 옵션은 유지하고 PENDING_PROVISIONING 기록', async () => {
    mockProvider.shouldFail = true;
    mockProvider.failMessage = 'POPBILL_DOWN';

    const res = await syncAddonsWithFlatRateProvider({
      db: mockDb,
      company_code: 'COMP_1',
      activeModules: { addon_hometax: { status: 'ACTIVE' } },
      previousModules: {},
      provider: mockProvider,
    });

    expect(res.success).toBe(false);
    expect(res.errors).toContain('POPBILL_DOWN');
    expect(updatedFields['activeModules.addon_hometax.sync_status']).toBe('PENDING_PROVISIONING');
    expect(updatedFields['activeModules.addon_hometax.sync_error']).toBe('POPBILL_DOWN');
  });

  it('홈택스 옵션 해지/만료 시 팝빌 정액제 해지 호출 및 CANCELLED 기록', async () => {
    const res = await syncAddonsWithFlatRateProvider({
      db: mockDb,
      company_code: 'COMP_1',
      activeModules: { addon_hometax: { status: 'EXPIRED' } },
      previousModules: { addon_hometax: { status: 'ACTIVE' } },
      provider: mockProvider,
    });

    expect(res.success).toBe(true);
    expect(mockProvider.calls).toHaveLength(1);
    expect(mockProvider.calls[0].method).toBe('cancelHometaxFlatRate');
    expect(updatedFields['activeModules.addon_hometax.sync_status']).toBe('CANCELLED');
  });

  it('옵션 상태 변화가 없으면 팝빌 API 호출 0회', async () => {
    const res = await syncAddonsWithFlatRateProvider({
      db: mockDb,
      company_code: 'COMP_1',
      activeModules: { addon_hometax: { status: 'ACTIVE' } },
      previousModules: { addon_hometax: { status: 'ACTIVE' } },
      provider: mockProvider,
    });

    expect(res.success).toBe(true);
    expect(mockProvider.calls).toHaveLength(0);
  });

  it('사업자등록번호가 없거나 유효하지 않으면 팝빌 호출 없이 BIZ_NO_REQUIRED 실패를 반환한다', async () => {
    storedData = {
      business_number: '1234567890',
      activeModules: {},
    };

    const res = await syncAddonsWithFlatRateProvider({
      db: mockDb,
      company_code: 'COMP_1',
      activeModules: { addon_hometax: { status: 'ACTIVE' } },
      previousModules: {},
      provider: mockProvider,
    });

    expect(res.success).toBe(false);
    expect(res.errors).toContain('BIZ_NO_REQUIRED');
    expect(mockProvider.calls).toHaveLength(0);
  });
});
