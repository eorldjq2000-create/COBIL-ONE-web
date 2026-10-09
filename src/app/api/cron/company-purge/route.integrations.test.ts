import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from './route';

const mocks = vi.hoisted(() => ({
  isAuthorizedCron: vi.fn(),
  getAdminDb: vi.fn(),
  logWORMEvent: vi.fn().mockResolvedValue({ logId: 'w1', wormHash: 'h1' }),
  auth: { deleteUsers: vi.fn(async () => ({ successCount: 0, failureCount: 0, errors: [] })) },
}));

vi.mock('@/lib/cronAuth', () => ({ isAuthorizedCron: mocks.isAuthorizedCron }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb, getAdminApp: () => ({}) }));
vi.mock('firebase-admin/auth', () => ({ getAuth: () => mocks.auth }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));

describe('company-purge WebhookConfigs & PublicApiKeys integration (C-W2b)', () => {
  let deletedWebhookConfigPaths: string[] = [];
  let deletedKeyIds: string[] = [];
  let setCompanyCalls: any[] = [];
  let keyDeleteThrow = false;

  beforeEach(() => {
    vi.clearAllMocks();
    deletedWebhookConfigPaths = [];
    deletedKeyIds = [];
    setCompanyCalls = [];
    keyDeleteThrow = false;
    mocks.isAuthorizedCron.mockReturnValue(true);
  });

  const setupMockDb = (targetCc: string) => {
    const targetCompanyDoc = {
      id: targetCc,
      data: () => ({ status: 'DELETED', purge_after: new Date(Date.now() - 1000) }),
      ref: {
        id: targetCc,
        listCollections: vi.fn().mockResolvedValue([]),
        set: vi.fn().mockImplementation((val) => setCompanyCalls.push(val)),
      },
    };

    const targetKey1 = {
      id: 'k1',
      data: () => ({ company_code: targetCc }),
      ref: {
        delete: vi.fn().mockImplementation(async () => {
          if (keyDeleteThrow) throw new Error('key delete fail');
          deletedKeyIds.push('k1');
        }),
      },
    };
    const targetKey2 = {
      id: 'k2',
      data: () => ({ company_code: targetCc }),
      ref: {
        delete: vi.fn().mockImplementation(async () => {
          if (keyDeleteThrow) throw new Error('key delete fail');
          deletedKeyIds.push('k2');
        }),
      },
    };
    const otherKey = {
      id: 'k_other',
      data: () => ({ company_code: 'OTHER_CC' }),
      ref: {
        delete: vi.fn().mockImplementation(async () => {
          deletedKeyIds.push('k_other');
        }),
      },
    };

    mocks.getAdminDb.mockReturnValue({
      collection: (col: string) => {
        if (col === 'Companies') {
          return {
            where: () => ({
              get: async () => ({ docs: [targetCompanyDoc] }),
            }),
          };
        }
        if (col === 'WebhookConfigs') {
          return {
            doc: (docId: string) => ({
              delete: vi.fn().mockImplementation(async () => {
                deletedWebhookConfigPaths.push(`WebhookConfigs/${docId}`);
              }),
            }),
          };
        }
        if (col === 'PublicApiKeys') {
          return {
            where: (field: string, op: string, val: string) => ({
              get: async () => ({
                docs: [targetKey1, targetKey2, otherKey].filter(
                  (k) => k.data().company_code === val
                ),
              }),
            }),
          };
        }
        if (col === 'Users') {
          return {
            where: () => ({
              limit: () => ({ get: async () => ({ docs: [] }) }),
            }),
          };
        }
        return { doc: () => ({ delete: vi.fn() }), where: () => ({ get: async () => ({ docs: [] }) }) };
      },
      recursiveDelete: vi.fn().mockResolvedValue(undefined),
    });
  };

  it('1. 대상 회사의 키 2개와 설정 1개를 삭제하고, 다른 회사 키는 0개 삭제', async () => {
    setupMockDb('COMP_TARGET');

    const res = await GET(new Request('http://localhost/api/cron/company-purge'));
    expect(res.status).toBe(200);

    expect(deletedWebhookConfigPaths).toEqual(['WebhookConfigs/COMP_TARGET']);
    expect(deletedKeyIds).toEqual(['k1', 'k2']);
    expect(deletedKeyIds).not.toContain('k_other');
    expect(setCompanyCalls).toHaveLength(1);
    expect(setCompanyCalls[0].status).toBe('PURGED');
  });

  it('2. 키 삭제가 throw -> PURGED 쓰기 0', async () => {
    keyDeleteThrow = true;
    setupMockDb('COMP_TARGET');

    const res = await GET(new Request('http://localhost/api/cron/company-purge'));
    expect(res.status).toBe(500);

    expect(setCompanyCalls).toHaveLength(0);
  });
});
