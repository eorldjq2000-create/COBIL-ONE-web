import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  logAuditAction: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/auditLogger', () => ({ logAuditAction: mocks.logAuditAction }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

const makeReq = (body?: any) =>
  new NextRequest('http://localhost:3000/api/scm/clients/c1/po-block', {
    method: 'POST',
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

describe('/api/scm/clients/[id]/po-block', () => {
  beforeEach(() => vi.clearAllMocks());

  it('admin can block supplier (200 + updates po_blocked and reason)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'admin_1', userData: { company_code: 'COMP_A', role: 'admin', branch_code: 'HQ' } });
    const updateMock = vi.fn();
    const mockDb = {
      collection: vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => ({})) })) })) })),
      runTransaction: vi.fn(async (cb: (t: any) => Promise<any>) => cb({
        get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ client_name: '공급사', po_blocked: false }) }),
        update: updateMock,
      })),
    };
    mocks.getAdminDb.mockReturnValue(mockDb);

    const res = await POST(makeReq({ blocked: true, reason: '품질 불량 지속' }), { params: Promise.resolve({ id: 'c1' }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.blocked).toBe(true);
    expect(json.reason).toBe('품질 불량 지속');
    expect(updateMock).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ po_blocked: true, po_block_reason: '품질 불량 지속' }));
    expect(mocks.logAuditAction).toHaveBeenCalledTimes(1);
  });

  it('admin can unblock supplier (200 + sets po_blocked: false and reason: null)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'admin_1', userData: { company_code: 'COMP_A', role: 'master', branch_code: 'HQ' } });
    const updateMock = vi.fn();
    const mockDb = {
      collection: vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => ({})) })) })) })),
      runTransaction: vi.fn(async (cb: (t: any) => Promise<any>) => cb({
        get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ client_name: '공급사', po_blocked: true }) }),
        update: updateMock,
      })),
    };
    mocks.getAdminDb.mockReturnValue(mockDb);

    const res = await POST(makeReq({ blocked: false }), { params: Promise.resolve({ id: 'c1' }) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.blocked).toBe(false);
    expect(json.reason).toBeNull();
    expect(updateMock).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ po_blocked: false, po_block_reason: null }));
  });

  it('regular member returns 403 and performs 0 writes', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'COMP_A', role: 'member' } });
    const runTransactionMock = vi.fn();
    mocks.getAdminDb.mockReturnValue({ runTransaction: runTransactionMock });

    const res = await POST(makeReq({ blocked: true }), { params: Promise.resolve({ id: 'c1' }) });
    expect(res.status).toBe(403);
    expect(runTransactionMock).toHaveBeenCalledTimes(0);
  });

  it('returns 404 when client does not exist', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'a1', userData: { company_code: 'COMP_A', role: 'admin' } });
    const mockDb = {
      collection: vi.fn(() => ({ doc: vi.fn(() => ({ collection: vi.fn(() => ({ doc: vi.fn(() => ({})) })) })) })),
      runTransaction: vi.fn(async (cb: (t: any) => Promise<any>) => cb({
        get: vi.fn().mockResolvedValue({ exists: false }),
        update: vi.fn(),
      })),
    };
    mocks.getAdminDb.mockReturnValue(mockDb);

    const res = await POST(makeReq({ blocked: true }), { params: Promise.resolve({ id: 'non_existent' }) });
    expect(res.status).toBe(404);
  });

  it('returns 400 and performs 0 writes when reason exceeds 200 characters', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'a1', userData: { company_code: 'COMP_A', role: 'admin' } });
    const runTransactionMock = vi.fn();
    mocks.getAdminDb.mockReturnValue({ runTransaction: runTransactionMock });

    const res = await POST(makeReq({ blocked: true, reason: 'A'.repeat(201) }), { params: Promise.resolve({ id: 'c1' }) });
    expect(res.status).toBe(400);
    expect(runTransactionMock).toHaveBeenCalledTimes(0);
  });
});
