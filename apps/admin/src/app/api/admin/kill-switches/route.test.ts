import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET, PUT } from './route';
import { defaultSwitches } from '@/lib/killSwitches';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  logAuditEvent: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), {
      status,
      headers: { 'Content-Type': 'application/json' },
    }),
}));

const mockDocGet = vi.fn();
const mockTxGet = vi.fn();
const mockTxSet = vi.fn();
const mockRunTransaction = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        get: mockDocGet,
      })),
    })),
    runTransaction: vi.fn((cb) => mockRunTransaction(cb)),
  },
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: () => 'MOCK_TIMESTAMP',
  },
}));

const superAdminSession = {
  uid: 'super_admin_1',
  email: 'super@cobil.kr',
  role: 'admin',
  superAdmin: true,
  sessionToken: 'token_super',
};

const normalAdminSession = {
  uid: 'normal_admin_1',
  email: 'normal@cobil.kr',
  role: 'admin',
  superAdmin: false,
  sessionToken: 'token_normal',
};

describe('Admin Kill Switches API Route', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue(superAdminSession as any);
  });

  it('1: should return 403 and perform 0 writes when caller is not superAdmin', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(normalAdminSession as any);
    const req = new NextRequest('http://localhost:3000/api/admin/kill-switches', {
      method: 'PUT',
      body: JSON.stringify({ key: 'codef_finance', enabled: false }),
    });
    const res = await PUT(req);
    expect(res.status).toBe(403);
    expect(mockRunTransaction).not.toHaveBeenCalled();
    expect(mockTxSet).not.toHaveBeenCalled();
  });

  it('2: should return 400 and perform 0 writes when key is outside whitelist', async () => {
    const req = new NextRequest('http://localhost:3000/api/admin/kill-switches', {
      method: 'PUT',
      body: JSON.stringify({ key: 'unknown_switch_key', enabled: true }),
    });
    const res = await PUT(req);
    expect(res.status).toBe(400);
    expect(mockRunTransaction).not.toHaveBeenCalled();
    expect(mockTxSet).not.toHaveBeenCalled();
  });

  it('3: should create all 5 keys as true when doc does not exist and codef_finance is true', async () => {
    mockTxGet.mockResolvedValue({ exists: false, data: () => ({}) });
    mockRunTransaction.mockImplementation(async (cb) => {
      return cb({ get: mockTxGet, set: mockTxSet });
    });

    const req = new NextRequest('http://localhost:3000/api/admin/kill-switches', {
      method: 'PUT',
      body: JSON.stringify({ key: 'codef_finance', enabled: true }),
    });
    const res = await PUT(req);
    expect(res.status).toBe(200);
    expect(mockTxSet).toHaveBeenCalledTimes(1);
    const setPayload = mockTxSet.mock.calls[0][1];
    expect(setPayload.kill_switches).toEqual(defaultSwitches());
  });

  it('4: should update only the target key when doc exists', async () => {
    mockTxGet.mockResolvedValue({
      exists: true,
      data: () => ({
        kill_switches: {
          ml_demand_sensing: true,
          dhl_tracking: true,
          popbill_tax: true,
          codef_finance: true,
          document_ai_ocr: true,
          public_api: false,
          customer_webhook: false,
        },
      }),
    });
    mockRunTransaction.mockImplementation(async (cb) => {
      return cb({ get: mockTxGet, set: mockTxSet });
    });

    const req = new NextRequest('http://localhost:3000/api/admin/kill-switches', {
      method: 'PUT',
      body: JSON.stringify({ key: 'codef_finance', enabled: false }),
    });
    const res = await PUT(req);
    expect(res.status).toBe(200);
    expect(mockTxSet).toHaveBeenCalledTimes(1);
    const setPayload = mockTxSet.mock.calls[0][1];
    expect(setPayload.kill_switches.codef_finance).toBe(false);
    expect(setPayload.kill_switches.popbill_tax).toBe(true);
    expect(setPayload.kill_switches.public_api).toBe(false);
    expect(setPayload.kill_switches.customer_webhook).toBe(false);
  });

  it('5: should log audit event exactly once on update', async () => {
    mockTxGet.mockResolvedValue({
      exists: true,
      data: () => ({
        kill_switches: { codef_finance: true },
      }),
    });
    mockRunTransaction.mockImplementation(async (cb) => {
      return cb({ get: mockTxGet, set: mockTxSet });
    });

    const req = new NextRequest('http://localhost:3000/api/admin/kill-switches', {
      method: 'PUT',
      body: JSON.stringify({ key: 'codef_finance', enabled: false }),
    });
    const res = await PUT(req);
    expect(res.status).toBe(200);
    expect(logAuditEvent).toHaveBeenCalledTimes(1);
    expect(logAuditEvent).toHaveBeenCalledWith(
      'KILL_SWITCH_UPDATE',
      superAdminSession,
      expect.objectContaining({
        key: 'codef_finance',
        before: true,
        after: false,
      })
    );
  });

  it('6: GET should return exists: false and default true values when doc not found', async () => {
    mockDocGet.mockResolvedValue({ exists: false });
    const res = await GET(new NextRequest('http://localhost:3000/api/admin/kill-switches'));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.exists).toBe(false);
    expect(body.kill_switches.codef_finance).toBe(true);
    expect(body.kill_switches.public_api).toBe(false);
    expect(body.kill_switches.customer_webhook).toBe(false);
  });
});
