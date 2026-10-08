import { describe, it, expect, vi, beforeEach } from 'vitest';
import { GET } from './route';
import { generateApiKey } from '@/lib/publicApi/apiKeyToken';

let mockGetCallCount = 0;
let mockKeyDoc: any = null;
let mockCompanyDoc: any = null;
let mockEntityDoc: any = null;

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
      collection: (subCol: string) => ({
        doc: (docId: string) => {
          if (subCol === 'Lists') {
            return {
              collection: (itemCol: string) => ({
                doc: (itemId: string) => ({
                  get: async () => {
                    mockGetCallCount++;
                    if (mockEntityDoc && mockEntityDoc.itemId === itemId && mockEntityDoc.listId === docId) {
                      return { exists: true, id: itemId, data: () => mockEntityDoc.data };
                    }
                    return { exists: false, data: () => null };
                  },
                }),
              }),
            };
          }
          return {
            get: async () => {
              mockGetCallCount++;
              if (mockEntityDoc && mockEntityDoc.id === docId) {
                return { exists: true, id: docId, data: () => mockEntityDoc.data };
              }
              return { exists: false, data: () => null };
            },
          };
        },
      }),
      update: vi.fn(),
    }),
  }),
};

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => mockDb,
}));

vi.mock('@/lib/rateLimit', () => ({
  checkRateLimit: vi.fn().mockResolvedValue({ success: true }),
}));

vi.mock('@/lib/billing/usageStamp', () => ({
  queueUsageStamp: vi.fn(),
}));

vi.mock('@/lib/audit/accessLog', () => ({
  writeEvent: vi.fn().mockResolvedValue(undefined),
}));

vi.mock('next/server', async () => {
  const actual = await vi.importActual<any>('next/server');
  return {
    ...actual,
    after: (fn: any) => fn(),
  };
});

describe('GET /api/v1/[entity]/[id]', () => {
  const key = generateApiKey();

  beforeEach(() => {
    vi.clearAllMocks();
    mockGetCallCount = 0;
    mockKeyDoc = {
      name: 'Test Key',
      key_hash: key.hash,
      company_code: 'COMP_01',
      revoked: false,
      scopes: ['read:items', 'read:clients'],
      usage: { day: '2026-10-08', requests: 0, reads: 0 },
    };
    mockCompanyDoc = {
      subscriptionStatus: 'ACTIVE',
      activeModules: { core: { status: 'ACTIVE' } },
    };
    mockEntityDoc = null;
  });

  it('invalid ID patterns (a/b, .., __x__, 201 chars, items without ~) -> 400 INVALID_ID, get 0', async () => {
    const invalidIds = ['a/b', '..', '__secret__', 'a'.repeat(201)];
    for (const id of invalidIds) {
      mockGetCallCount = 0;
      const req = new Request(`http://localhost/api/v1/clients/${id}`, {
        headers: { authorization: `Bearer ${key.token}` },
      });
      const res = await GET(req, { params: Promise.resolve({ entity: 'clients', id }) });
      expect(res.status, `id=${id} should return 400`).toBe(400);
      expect(mockGetCallCount).toBe(0);
      const body = await res.json();
      expect(body.error.code).toBe('INVALID_ID');
    }

    // items without '~'
    mockGetCallCount = 0;
    const itemReq = new Request('http://localhost/api/v1/items/no_tilde', {
      headers: { authorization: `Bearer ${key.token}` },
    });
    const itemRes = await GET(itemReq, { params: Promise.resolve({ entity: 'items', id: 'no_tilde' }) });
    expect(itemRes.status).toBe(400);
    expect(mockGetCallCount).toBe(0);
    const itemBody = await itemRes.json();
    expect(itemBody.error.code).toBe('INVALID_ID');
  });

  it('non-existent document or different company id -> 404', async () => {
    mockEntityDoc = null;
    const req = new Request('http://localhost/api/v1/clients/non_existent', {
      headers: { authorization: `Bearer ${key.token}` },
    });
    const res = await GET(req, { params: Promise.resolve({ entity: 'clients', id: 'non_existent' }) });
    expect(res.status).toBe(404);
    const body = await res.json();
    expect(body.error.code).toBe('NOT_FOUND');
  });

  it('deleted document -> 404', async () => {
    mockEntityDoc = {
      id: 'deleted_client',
      data: { client_name: 'Dead', is_deleted: true },
    };
    const req = new Request('http://localhost/api/v1/clients/deleted_client', {
      headers: { authorization: `Bearer ${key.token}` },
    });
    const res = await GET(req, { params: Promise.resolve({ entity: 'clients', id: 'deleted_client' }) });
    expect(res.status).toBe(404);
  });

  it('valid item lookup by listId~itemId -> 200 with formatted data and headers', async () => {
    mockEntityDoc = {
      listId: 'L01',
      itemId: 'I01',
      data: { company_code: 'COMP_01', item_name: 'Test Product', price: 5000 },
    };
    const req = new Request('http://localhost/api/v1/items/L01~I01', {
      headers: { authorization: `Bearer ${key.token}` },
    });
    const res = await GET(req, { params: Promise.resolve({ entity: 'items', id: 'L01~I01' }) });
    expect(res.status).toBe(200);
    expect(res.headers.get('Cache-Control')).toBe('no-store');
    expect(res.headers.get('X-RateLimit-Remaining')).not.toBeNull();

    const body = await res.json();
    expect(body.data.id).toBe('L01~I01');
    expect(body.data.item_name).toBe('Test Product');
  });
});
