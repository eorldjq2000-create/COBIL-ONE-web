import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET as getList } from '@/app/api/v1/[entity]/route';
import { generateApiKey } from './apiKeyToken';
import { writeEvent } from '@/lib/audit/accessLog';
import { queueUsageStamp } from '@/lib/billing/usageStamp';
import { scheduleApiKeyUsage } from './apiKeyAuth';

let mockKeyDoc: any = null;
let mockCompanyDoc: any = null;
let mockDbDocs: any[] = [];
let keyUpdatesCount = 0;

const createQueryChain = () => ({
  orderBy: () => ({
    limit: (lim: number) => ({ get: async () => ({ docs: mockDbDocs.slice(0, lim) }) }),
  }),
});

const mockDb = {
  collection: (col: string) => ({
    doc: (id: string) => ({
      get: async () => {
        if (col === 'System_Config') return { exists: true, data: () => ({ kill_switches: { public_api: true } }) };
        if (col === 'system_config') return { exists: true, data: () => ({ public_api_daily_requests: 300, public_api_daily_reads: 3000 }) };
        if (col === 'PublicApiKeys') return { exists: mockKeyDoc !== null, id, data: () => mockKeyDoc };
        if (col === 'Companies') return { exists: mockCompanyDoc !== null, data: () => mockCompanyDoc };
        return { exists: false, data: () => null };
      },
      collection: () => createQueryChain(),
      update: async () => { keyUpdatesCount++; },
    }),
  }),
  collectionGroup: () => ({ where: () => createQueryChain() }),
};

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockDb }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: vi.fn().mockResolvedValue({ success: true }) }));
vi.mock('@/lib/audit/accessLog', () => ({ writeEvent: vi.fn().mockResolvedValue(undefined) }));
vi.mock('@/lib/billing/usageStamp', () => ({ queueUsageStamp: vi.fn() }));
vi.mock('./apiKeyAuth', async () => {
  const actual = await vi.importActual<any>('./apiKeyAuth');
  return { ...actual, scheduleApiKeyUsage: vi.fn().mockImplementation(actual.scheduleApiKeyUsage) };
});
vi.mock('next/server', async () => {
  const actual = await vi.importActual<any>('next/server');
  return { ...actual, after: (fn: any) => fn() };
});

describe('v1AccessLog - Audit logging, usage stamping, and reads calculation', () => {
  const key = generateApiKey();
  const keyId = key.token.slice(4, 20);

  beforeEach(() => {
    vi.clearAllMocks();
    keyUpdatesCount = 0;
    mockDbDocs = [];
    mockKeyDoc = {
      name: 'Log Test Key', key_hash: key.hash, company_code: 'COMP_LOG', revoked: false,
      scopes: ['read:clients', 'read:items'], usage: { day: '2026-10-08', requests: 0, reads: 0 },
    };
    mockCompanyDoc = {
      subscriptionStatus: 'ACTIVE',
      activeModules: { core: { status: 'ACTIVE' }, sales: { status: 'ACTIVE' }, scm: { status: 'ACTIVE' } },
    };
  });

  it('successful clients query logs writeEvent with subjects and count, while items logs 0 writeEvent', async () => {
    mockDbDocs = [{ id: 'client_A', data: () => ({ client_name: 'Client A' }) }, { id: 'client_B', data: () => ({ client_name: 'Client B' }) }];
    const clientReq = new Request('http://localhost/api/v1/clients', { headers: { authorization: `Bearer ${key.token}` } });
    const clientRes = await getList(clientReq, { params: Promise.resolve({ entity: 'clients' }) });
    expect(clientRes.status).toBe(200);

    expect(writeEvent).toHaveBeenCalledTimes(1);
    expect(writeEvent).toHaveBeenCalledWith(
      'COMP_LOG', `apikey_${keyId}`, { uid: `apikey_${keyId}`, company_code: 'COMP_LOG', name: 'Log Test Key', role: 'api_key' },
      expect.objectContaining({ s: ['client_A', 'client_B'], n: 2, r: 'OK' }), expect.anything()
    );

    vi.mocked(writeEvent).mockClear();
    mockDbDocs = [{ id: 'item_1', ref: { path: 'Companies/COMP_LOG/Lists/L1/Items/item_1' }, data: () => ({ company_code: 'COMP_LOG', item_name: 'Item 1' }) }];
    const itemReq = new Request('http://localhost/api/v1/items', { headers: { authorization: `Bearer ${key.token}` } });
    const itemRes = await getList(itemReq, { params: Promise.resolve({ entity: 'items' }) });
    expect(itemRes.status).toBe(200);
    expect(writeEvent).toHaveBeenCalledTimes(0);
  });

  it('clients 403 INSUFFICIENT_SCOPE logs writeEvent with r=INSUFFICIENT_SCOPE and 0 other writes', async () => {
    mockKeyDoc.scopes = ['read:items'];
    const req = new Request('http://localhost/api/v1/clients', { headers: { authorization: `Bearer ${key.token}` } });
    const res = await getList(req, { params: Promise.resolve({ entity: 'clients' }) });
    expect(res.status).toBe(403);
    expect((await res.json()).error.code).toBe('INSUFFICIENT_SCOPE');

    expect(writeEvent).toHaveBeenCalledTimes(1);
    expect(writeEvent).toHaveBeenCalledWith(
      'COMP_LOG', `apikey_${keyId}`, { uid: `apikey_${keyId}`, company_code: 'COMP_LOG', name: 'Log Test Key', role: 'api_key' },
      expect.objectContaining({ r: 'INSUFFICIENT_SCOPE', n: 0 }), expect.anything()
    );
    expect(keyUpdatesCount).toBe(0);
  });

  it('usage reads equals scanned (empty result is 1) and calls queueUsageStamp once', async () => {
    mockDbDocs = [];
    const reqEmpty = new Request('http://localhost/api/v1/clients', { headers: { authorization: `Bearer ${key.token}` } });
    await getList(reqEmpty, { params: Promise.resolve({ entity: 'clients' }) });

    expect(scheduleApiKeyUsage).toHaveBeenCalledWith(expect.objectContaining({ company_code: 'COMP_LOG' }), 1);
    expect(queueUsageStamp).toHaveBeenCalledTimes(1);
    expect(queueUsageStamp).toHaveBeenCalledWith('COMP_LOG', `apikey_${keyId}`, 'core', 'DOWNLOAD', '/api/v1/clients');

    vi.mocked(scheduleApiKeyUsage).mockClear();
    vi.mocked(queueUsageStamp).mockClear();
    mockDbDocs = [{ id: 'c1', data: () => ({ client_name: 'C1' }) }, { id: 'c2', data: () => ({ client_name: 'C2' }) }, { id: 'c3', data: () => ({ client_name: 'C3' }) }];
    const reqThree = new Request('http://localhost/api/v1/clients', { headers: { authorization: `Bearer ${key.token}` } });
    await getList(reqThree, { params: Promise.resolve({ entity: 'clients' }) });

    expect(scheduleApiKeyUsage).toHaveBeenCalledWith(expect.objectContaining({ company_code: 'COMP_LOG' }), 3);
    expect(queueUsageStamp).toHaveBeenCalledTimes(1);
  });
});
