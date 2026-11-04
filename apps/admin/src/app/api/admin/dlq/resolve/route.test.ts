import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { verifyAdmin, logAuditEvent, type AdminSession } from '@/lib/auth/verifyAdmin';

const mockTransaction = {
  get: vi.fn(),
  update: vi.fn(),
};

const { mockDoc, mockCollection, mockRunTransaction } = vi.hoisted(() => {
  const mockDoc = vi.fn((id: string) => ({ id, path: `System_DLQ/${id}` }));
  const mockCollection = vi.fn(() => ({ doc: mockDoc }));
  const mockRunTransaction = vi.fn();
  return { mockDoc, mockCollection, mockRunTransaction };
});

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  logAuditEvent: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: mockCollection,
    runTransaction: mockRunTransaction,
  },
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: () => 'MOCK_SERVER_TIMESTAMP',
  },
}));

const dummyAdminSession: AdminSession = {
  uid: 'admin_dlq_resolver',
  email: 'admin@cobil.kr',
  role: 'admin',
  superAdmin: false,
  sessionToken: 'token_resolver',
};

describe('Admin DLQ Resolve API Route (POST)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue(dummyAdminSession);
    vi.mocked(logAuditEvent).mockResolvedValue(true);
    mockRunTransaction.mockImplementation(async (cb: (tx: typeof mockTransaction) => Promise<unknown>) => {
      return cb(mockTransaction);
    });
  });

  it('1: should return 401 and 0 writes when unauthenticated', async () => {
    vi.mocked(verifyAdmin).mockRejectedValue(
      new Error('AUTH_MISSING: Authorization Bearer token is required.')
    );

    const req = new NextRequest('http://localhost:3000/api/admin/dlq/resolve', {
      method: 'POST',
      body: JSON.stringify({ dlqItemId: 'item_123' }),
    });
    const res = await POST(req);

    expect(res.status).toBe(401);
    expect(mockRunTransaction).not.toHaveBeenCalled();
    expect(mockTransaction.update).not.toHaveBeenCalled();
    expect(logAuditEvent).not.toHaveBeenCalled();
  });

  it('2: should return 400 and perform 0 writes on invalid body payloads', async () => {
    const invalidPayloads: unknown[] = [
      { dlqItemId: 'a/b' },
      { dlqItemId: 'a'.repeat(129) },
      { dlqItemId: '' },
      { dlqItemId: 12345 },
      { dlqItemId: 'valid_id', extraKey: true },
      {},
      [],
      null,
    ];

    for (const payload of invalidPayloads) {
      vi.clearAllMocks();
      vi.mocked(verifyAdmin).mockResolvedValue(dummyAdminSession);
      mockRunTransaction.mockImplementation(async (cb: (tx: typeof mockTransaction) => Promise<unknown>) => {
        return cb(mockTransaction);
      });

      const req = new NextRequest('http://localhost:3000/api/admin/dlq/resolve', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      const res = await POST(req);

      expect(res.status).toBe(400);
      expect(mockRunTransaction).not.toHaveBeenCalled();
      expect(mockTransaction.update).not.toHaveBeenCalled();
      expect(logAuditEvent).not.toHaveBeenCalled();
    }
  });

  it('3: should return 404 and perform 0 writes when item does not exist', async () => {
    mockTransaction.get.mockResolvedValue({
      exists: false,
      data: () => undefined,
    });

    const req = new NextRequest('http://localhost:3000/api/admin/dlq/resolve', {
      method: 'POST',
      body: JSON.stringify({ dlqItemId: 'missing_dlq_id' }),
    });
    const res = await POST(req);

    expect(res.status).toBe(404);
    expect(mockTransaction.update).not.toHaveBeenCalled();
    expect(logAuditEvent).not.toHaveBeenCalled();
  });

  it('4: should return duplicate 200 and perform 0 writes if already resolved', async () => {
    mockTransaction.get.mockResolvedValue({
      exists: true,
      data: () => ({
        resolved: true,
        company_code: 'COMP_X',
      }),
    });

    const req = new NextRequest('http://localhost:3000/api/admin/dlq/resolve', {
      method: 'POST',
      body: JSON.stringify({ dlqItemId: 'already_resolved_id' }),
    });
    const res = await POST(req);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ ok: true, duplicate: true });
    expect(mockTransaction.update).not.toHaveBeenCalled();
    expect(logAuditEvent).not.toHaveBeenCalled();
  });

  it('5: should update exactly 3 fields and log audit event once on success', async () => {
    mockTransaction.get.mockResolvedValue({
      exists: true,
      data: () => ({
        resolved: false,
        company_code: 'COMP_TARGET',
      }),
    });

    const req = new NextRequest('http://localhost:3000/api/admin/dlq/resolve', {
      method: 'POST',
      body: JSON.stringify({ dlqItemId: 'target_dlq_123' }),
    });
    const res = await POST(req);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ ok: true, dlqItemId: 'target_dlq_123' });

    expect(mockTransaction.update).toHaveBeenCalledTimes(1);
    const updateArgs = mockTransaction.update.mock.calls[0];
    const updatePayload = updateArgs[1] as Record<string, unknown>;

    expect(Object.keys(updatePayload).sort()).toEqual([
      'resolved',
      'resolved_at',
      'resolved_by',
    ].sort());
    expect(updatePayload.resolved).toBe(true);
    expect(updatePayload.resolved_by).toBe(dummyAdminSession.uid);
    expect(updatePayload.resolved_at).toBe('MOCK_SERVER_TIMESTAMP');

    expect(logAuditEvent).toHaveBeenCalledTimes(1);
    expect(logAuditEvent).toHaveBeenCalledWith('RESOLVE_DLQ', dummyAdminSession, {
      targetId: 'System_DLQ/target_dlq_123',
      company_code: 'COMP_TARGET',
    });
  });
});
