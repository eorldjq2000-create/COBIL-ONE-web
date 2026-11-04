import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { verifyAdmin, type AdminSession } from '@/lib/auth/verifyAdmin';

const { mockGet, mockLimit, mockOrderBy, mockWhere, mockCollection } = vi.hoisted(() => {
  const mockGet = vi.fn();
  const mockLimit = vi.fn(() => ({ get: mockGet }));
  const mockOrderBy = vi.fn(() => ({ limit: mockLimit }));
  const mockWhere = vi.fn(() => ({ orderBy: mockOrderBy }));
  const mockCollection = vi.fn(() => ({ where: mockWhere }));
  return { mockGet, mockLimit, mockOrderBy, mockWhere, mockCollection };
});

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: mockCollection,
  },
}));

const dummyAdminSession: AdminSession = {
  uid: 'admin_dlq_tester',
  email: 'admin@cobil.kr',
  role: 'admin',
  superAdmin: false,
  sessionToken: 'token_dummy',
};

describe('Admin DLQ GET API Route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue(dummyAdminSession);
  });

  it('1: should return 401 and 0 queries when unauthenticated', async () => {
    vi.mocked(verifyAdmin).mockRejectedValue(
      new Error('AUTH_MISSING: Authorization Bearer token is required.')
    );
    const req = new NextRequest('http://localhost:3000/api/admin/dlq', {
      method: 'GET',
    });
    const res = await GET(req);

    expect(res.status).toBe(401);
    expect(mockCollection).not.toHaveBeenCalled();
    expect(mockWhere).not.toHaveBeenCalled();
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('2: should return items with proper structure and without payload_data', async () => {
    const fakeDocs = [
      {
        id: 'dlq_1',
        data: () => ({
          company_code: 'COMP_A',
          original_collection: 'orders',
          error_reason: 'Network timeout',
          payload_data: { secret: 'sensitive_payload' },
          created_at: { toMillis: () => 1727680000000 },
          resolved: false,
        }),
      },
      {
        id: 'dlq_2',
        data: () => ({
          company_code: null,
          original_action: { event_type: 'relay_post_event' },
          error_reason: 'Postgres unreachable',
          payload_data: { raw: 'relay_payload' },
          created_at: 1727690000000,
          resolved: false,
        }),
      },
      {
        id: 'dlq_3',
        data: () => ({
          company_code: undefined,
          error_reason: 'Unknown failure',
          payload_data: { dummy: 123 },
          created_at: null,
          resolved: false,
        }),
      },
    ];

    mockGet.mockResolvedValue({
      docs: fakeDocs,
      size: fakeDocs.length,
    });

    const req = new NextRequest('http://localhost:3000/api/admin/dlq', {
      method: 'GET',
    });
    const res = await GET(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.truncated).toBe(false);
    expect(body.items).toHaveLength(3);

    expect(body.items[0]).toEqual({
      id: 'dlq_1',
      company_code: 'COMP_A',
      source: 'orders',
      error_reason: 'Network timeout',
      created_at: 1727680000000,
    });
    expect(body.items[0]).not.toHaveProperty('payload_data');

    expect(body.items[1]).toEqual({
      id: 'dlq_2',
      company_code: null,
      source: 'relay_post_event',
      error_reason: 'Postgres unreachable',
      created_at: 1727690000000,
    });
    expect(body.items[1]).not.toHaveProperty('payload_data');

    expect(body.items[2].source).toBe('-');
    expect(body.items[2].company_code).toBeNull();
    expect(body.items[2]).not.toHaveProperty('payload_data');
  });

  it('3: should set truncated to true when size equals 100', async () => {
    const hundredDocs = Array.from({ length: 100 }, (_, i) => ({
      id: `dlq_${i}`,
      data: () => ({
        company_code: `COMP_${i}`,
        original_collection: 'vouchers',
        error_reason: 'Fail',
        created_at: 1727680000000,
        resolved: false,
      }),
    }));

    mockGet.mockResolvedValue({
      docs: hundredDocs,
      size: 100,
    });

    const req = new NextRequest('http://localhost:3000/api/admin/dlq', {
      method: 'GET',
    });
    const res = await GET(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.truncated).toBe(true);
    expect(body.items).toHaveLength(100);
  });
});
