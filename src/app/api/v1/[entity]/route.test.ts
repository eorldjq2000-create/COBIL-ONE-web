import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from './route';
import { generateApiKey } from '@/lib/publicApi/apiKeyToken';
import { encodeCursor } from '@/lib/publicApi/entityQuery';

let mockDbDocs: any[] = [];
let mockGetCallCount = 0;
let mockKeyDoc: any = null;
let mockCompanyDoc: any = null;

const createQueryChain = () => ({
  orderBy: () => ({
    limit: (lim: number) => ({ get: async () => { mockGetCallCount++; return { docs: mockDbDocs.slice(0, lim) }; } }),
    startAfter: () => ({ limit: (lim: number) => ({ get: async () => { mockGetCallCount++; return { docs: mockDbDocs.slice(0, lim) }; } }) }),
  }),
});

const mockDb = {
  collection: (col: string) => ({
    doc: (id: string) => ({
      get: async () => {
        mockGetCallCount++;
        if (col === 'System_Config') return { exists: true, data: () => ({ kill_switches: { public_api: true } }) };
        if (col === 'system_config') return { exists: true, data: () => ({ public_api_daily_requests: 300, public_api_daily_reads: 3000 }) };
        if (col === 'PublicApiKeys') return { exists: mockKeyDoc !== null, id, data: () => mockKeyDoc };
        if (col === 'Companies') return { exists: mockCompanyDoc !== null, data: () => mockCompanyDoc };
        return { exists: false, data: () => null };
      },
      collection: () => createQueryChain(),
      update: vi.fn(),
    }),
  }),
  collectionGroup: () => ({ where: () => createQueryChain() }),
};

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockDb }));
vi.mock('@/lib/rateLimit', () => ({ checkRateLimit: vi.fn().mockResolvedValue({ success: true }) }));
vi.mock('@/lib/billing/usageStamp', () => ({ queueUsageStamp: vi.fn() }));
vi.mock('@/lib/audit/accessLog', () => ({ writeEvent: vi.fn().mockResolvedValue(undefined) }));
vi.mock('next/server', async () => {
  const actual = await vi.importActual<any>('next/server');
  return { ...actual, after: (fn: any) => fn() };
});

describe('GET /api/v1/[entity]', () => {
  const key = generateApiKey();

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCallCount = 0;
    mockDbDocs = [];
    mockKeyDoc = {
      name: 'Test Key', key_hash: key.hash, company_code: 'COMP_01', revoked: false,
      scopes: ['read:items', 'read:clients', 'read:sales-orders'], usage: { day: '2026-10-08', requests: 0, reads: 0 },
    };
    mockCompanyDoc = {
      subscriptionStatus: 'ACTIVE',
      activeModules: { core: { status: 'ACTIVE' }, sales: { status: 'ACTIVE' }, scm: { status: 'ACTIVE' } },
    };
  });

  it('/api/v1/users -> 404, get 0', async () => {
    const req = new Request('http://localhost/api/v1/users', { headers: { authorization: `Bearer ${key.token}` } });
    const res = await GET(req, { params: Promise.resolve({ entity: 'users' }) });
    expect(res.status).toBe(404);
    expect(mockGetCallCount).toBe(0);
    expect((await res.json()).error.code).toBe('NOT_FOUND');
  });

  it('limit invalid inputs (0, 101, -1, 1.5, abc, empty) -> 400, get 0', async () => {
    for (const lim of ['0', '101', '-1', '1.5', 'abc', '']) {
      mockGetCallCount = 0;
      const req = new Request(`http://localhost/api/v1/clients?limit=${lim}`, { headers: { authorization: `Bearer ${key.token}` } });
      const res = await GET(req, { params: Promise.resolve({ entity: 'clients' }) });
      expect(res.status).toBe(400);
      expect(mockGetCallCount).toBe(0);
      expect((await res.json()).error.code).toBe('INVALID_PARAM');
    }
  });

  it('updated_since -> 400 UNKNOWN_PARAM', async () => {
    const req = new Request('http://localhost/api/v1/clients?updated_since=2026-01-01', { headers: { authorization: `Bearer ${key.token}` } });
    const res = await GET(req, { params: Promise.resolve({ entity: 'clients' }) });
    expect(res.status).toBe(400);
    expect(mockGetCallCount).toBe(0);
    expect((await res.json()).error.code).toBe('UNKNOWN_PARAM');
  });

  it('cursor invalid (broken base64, dot-dot, slash, other company) -> 400', async () => {
    for (const cur of ['broken!!!', encodeCursor('../secret'), encodeCursor('other/path')]) {
      const req = new Request(`http://localhost/api/v1/clients?cursor=${cur}`, { headers: { authorization: `Bearer ${key.token}` } });
      const res = await GET(req, { params: Promise.resolve({ entity: 'clients' }) });
      expect(res.status).toBe(400);
      expect((await res.json()).error.code).toBe('INVALID_CURSOR');
    }

    const itemReq = new Request(`http://localhost/api/v1/items?cursor=${encodeCursor('Companies/other/Lists/L1/Items/I1')}`, {
      headers: { authorization: `Bearer ${key.token}` },
    });
    const itemRes = await GET(itemReq, { params: Promise.resolve({ entity: 'items' }) });
    expect(itemRes.status).toBe(400);
    expect((await itemRes.json()).error.code).toBe('INVALID_CURSOR');
  });

  it('pagination: limit items -> next_cursor exists, less than limit -> null', async () => {
    mockDbDocs = [{ id: 'client_01', data: () => ({ client_name: 'Alpha' }) }, { id: 'client_02', data: () => ({ client_name: 'Beta' }) }];
    const req = new Request('http://localhost/api/v1/clients?limit=2', { headers: { authorization: `Bearer ${key.token}` } });
    const res = await GET(req, { params: Promise.resolve({ entity: 'clients' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data).toHaveLength(2);
    expect(body.has_more).toBe(true);
    expect(body.next_cursor).toBe(encodeCursor('client_02'));

    const reqLess = new Request('http://localhost/api/v1/clients?limit=3', { headers: { authorization: `Bearer ${key.token}` } });
    const resLess = await GET(reqLess, { params: Promise.resolve({ entity: 'clients' }) });
    const bodyLess = await resLess.json();
    expect(bodyLess.has_more).toBe(false);
    expect(bodyLess.next_cursor).toBeNull();
  });

  it('sensitive fields omitted and required response headers present', async () => {
    mockDbDocs = [{ id: 'client_01', data: () => ({ client_name: 'Alpha', _secret: 'hide', password_hash: 'hide' }) }];
    const req = new Request('http://localhost/api/v1/clients?limit=10', { headers: { authorization: `Bearer ${key.token}` } });
    const res = await GET(req, { params: Promise.resolve({ entity: 'clients' }) });
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-RateLimit-Remaining')).not.toBeNull();
    expect(res.headers.get('Access-Control-Allow-Origin')).toBeNull();

    const body = await res.json();
    expect(body.data[0]._secret).toBeUndefined();
    expect(body.data[0].password_hash).toBeUndefined();
  });
});
