import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
}));

const mockCollectionGroup = vi.fn();
const mockCollection = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collectionGroup: (...args: any[]) => mockCollectionGroup(...args),
    collection: (...args: any[]) => mockCollection(...args),
  },
}));

function makeRef(companyCode: string, partnerId: string, validParent = true) {
  return {
    id: partnerId,
    parent: {
      id: 'EdiPartners',
      parent: {
        id: companyCode,
        parent: {
          id: validParent ? 'Companies' : 'OtherRoot',
        },
      },
    },
  };
}

function makeDoc(companyCode: string, partnerId: string, data: any, validParent = true) {
  return {
    id: partnerId,
    ref: makeRef(companyCode, partnerId, validParent),
    data: () => data,
  };
}

describe('GET /api/admin/edi-setup-fees', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects regular admin with 403 and 0 queries', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'u1', superAdmin: false } as any);
    const req = new NextRequest('http://localhost/api/admin/edi-setup-fees');
    const res = await GET(req);
    expect(res.status).toBe(403);
    expect(mockCollectionGroup).toHaveBeenCalledTimes(0);
  });

  it('rejects invalid view parameter with 400', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'u1', superAdmin: true } as any);
    const req = new NextRequest('http://localhost/api/admin/edi-setup-fees?view=invalid_view');
    const res = await GET(req);
    expect(res.status).toBe(400);
    expect(mockCollectionGroup).toHaveBeenCalledTimes(0);
  });

  it('fetches queue view, queries shape, filters archived/invalid, sorts, and checks no secret leaks', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'u1', superAdmin: true } as any);

    const doc1 = makeDoc('cc1', 'p1', {
      client_name: 'Client 1', transport: 'SFTP', status: 'SETUP',
      sftp: { pass: 'super-secret' }, counters: { n: 1 }, van: { id: 'v1' }, mapping: { m: 1 },
      setup_fee: { state: 'UNBILLED', changed_at: 100, note: 'n1', changed_by: 'adm' },
    });
    const doc2 = makeDoc('cc2', 'p2', {
      client_name: 'Client 2', transport: 'AS2', status: 'TEST',
      setup_fee: { state: 'BILLED', changed_at: 50, note: 'n2', changed_by: 'adm' },
    });
    const docArchived = makeDoc('cc1', 'p_arch', {
      client_name: 'Archived Client', status: 'SETUP', archived_at: 12345,
      setup_fee: { state: 'UNBILLED', changed_at: 10 },
    });
    const docBadRoot = makeDoc('cc1', 'p_bad', {
      client_name: 'Bad Root', status: 'SETUP',
      setup_fee: { state: 'UNBILLED', changed_at: 20 },
    }, false);

    const queueQueryMock = {
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({ docs: [doc1, doc2, docArchived, docBadRoot] }),
    };
    const anomalyQueryMock = {
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({ docs: [] }),
    };

    mockCollectionGroup.mockImplementation((name: string) => {
      expect(name).toBe('EdiPartners');
      return {
        where: (...args: any[]) => {
          if (args[0] === 'setup_fee.state') return queueQueryMock.where(...args);
          return anomalyQueryMock.where(...args);
        },
      };
    });

    mockCollection.mockImplementation((name: string) => ({
      doc: (id: string) => ({
        get: vi.fn().mockResolvedValue({
          exists: id === 'cc1',
          data: () => (id === 'cc1' ? { company_name: 'Company One' } : {}),
        }),
      }),
    }));

    const req = new NextRequest('http://localhost/api/admin/edi-setup-fees?view=queue');
    const res = await GET(req);
    expect(res.status).toBe(200);

    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.counts).toEqual({ queue: 2, anomaly: 0 });
    expect(json.truncated).toBe(false);
    expect(json.rows.length).toBe(2);

    // Sorted ascending by setup_fee.changed_at: doc2 (50) then doc1 (100)
    expect(json.rows[0].partner_id).toBe('p2');
    expect(json.rows[0].company_name).toBe(''); // cc2 doc not exists -> ''
    expect(json.rows[1].partner_id).toBe('p1');
    expect(json.rows[1].company_name).toBe('Company One');

    // Secret leakage verification
    const text = JSON.stringify(json);
    expect(text).not.toContain('super-secret');
    expect(text).not.toContain('sftp');
    expect(text).not.toContain('counters');
    expect(text).not.toContain('van');
    expect(text).not.toContain('mapping');
  });

  it('handles all view, descending sort, truncated calculation and empty results', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'u1', superAdmin: true } as any);

    const dummyDocs = Array.from({ length: 500 }, (_, i) =>
      makeDoc('cc1', `p${i}`, {
        client_name: `C${i}`, status: 'SETUP',
        setup_fee: { state: 'UNBILLED', changed_at: i },
      })
    );

    mockCollectionGroup.mockReturnValue({
      where: vi.fn().mockReturnThis(),
      limit: vi.fn().mockReturnThis(),
      get: vi.fn().mockResolvedValue({ docs: dummyDocs }),
    });

    mockCollection.mockReturnValue({
      doc: () => ({ get: vi.fn().mockResolvedValue({ exists: false }) }),
    });

    const req = new NextRequest('http://localhost/api/admin/edi-setup-fees?view=all');
    const res = await GET(req);
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.truncated).toBe(true);
    expect(json.rows[0].partner_id).toBe('p499'); // Descending order
  });
});
