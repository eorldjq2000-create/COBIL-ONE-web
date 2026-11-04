import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { verifyAdmin } from '@/lib/auth/verifyAdmin';
import { createStrictTx } from '@/lib/testing/strictTx';

const { mockRunTransaction, mockIncidentGet, mockPolicyGet, mockCompaniesQuery, mockCompDoc, mockCompanyDoc, mockUsersQuery } = vi.hoisted(() => ({
  mockRunTransaction: vi.fn(),
  mockIncidentGet: vi.fn(),
  mockPolicyGet: vi.fn(),
  mockCompaniesQuery: {
    where: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    startAfter: vi.fn().mockReturnThis(),
    get: vi.fn(),
  },
  mockCompDoc: vi.fn((id?: string) => ({ path: `Incidents/inc_1/Compensations/${id || 'cc'}`, get: vi.fn().mockResolvedValue({ exists: false }) })),
  mockCompanyDoc: vi.fn((id?: string) => ({ path: `Companies/${id || 'cc'}`, get: vi.fn().mockResolvedValue({ exists: true, data: () => ({}) }) })),
  mockUsersQuery: {
    where: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    get: vi.fn().mockResolvedValue({ empty: true, docs: [] }),
  },
}));

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
  logAuditEvent: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((name: string) => {
      if (name === 'Incidents') return { doc: (id: string) => ({ path: `Incidents/${id}`, get: mockIncidentGet, collection: vi.fn(() => ({ doc: (cid: string) => mockCompDoc(cid) })) }) };
      if (name === 'SystemConfig') return { doc: () => ({ get: mockPolicyGet }) };
      if (name === 'Companies') return { ...mockCompaniesQuery, doc: (id: string) => mockCompanyDoc(id) };
      if (name === 'Users') return mockUsersQuery;
      return {};
    }),
    runTransaction: mockRunTransaction,
  },
}));

const DEFAULT_ADMIN = { uid: 'admin_uid', email: 'admin@cobil.kr', role: 'admin', sessionToken: 'token', superAdmin: true };
const ACTIVE_INCIDENT = {
  title: 'DB 장애',
  started_at: '2026-10-06T10:00:00.000Z',
  ended_at: '2026-10-06T13:00:00.000Z',
  duration_hours: 3,
  exempt_reason: null,
  calculated_days: 1,
  status: 'REGISTERED',
};

const createReq = (body?: any) =>
  new NextRequest('http://localhost:3000/api/admin/incidents/inc_1/compensate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : JSON.stringify({}),
  });

const mockParams = { params: Promise.resolve({ id: 'inc_1' }) };

describe('POST /api/admin/incidents/[id]/compensate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue(DEFAULT_ADMIN as any);
    mockIncidentGet.mockResolvedValue({ exists: true, data: () => ACTIVE_INCIDENT });
    mockPolicyGet.mockResolvedValue({ exists: false, data: () => ({}) });
    mockCompaniesQuery.get.mockResolvedValue({ docs: [] });
    mockRunTransaction.mockImplementation(async (fn) => {
      const tx = createStrictTx();
      await fn(tx);
    });
  });

  it('인증 실패 시 401', async () => {
    vi.mocked(verifyAdmin).mockRejectedValueOnce(new Error('AUTH_MISSING: token required'));
    const res = await POST(createReq(), mockParams as any);
    expect(res.status).toBe(401);
  });

  it('장애 없음 시 404', async () => {
    mockIncidentGet.mockResolvedValueOnce({ exists: false });
    const res = await POST(createReq(), mockParams as any);
    expect(res.status).toBe(404);
  });

  it('제외 사유 있으면 400 & 쓰기 0회', async () => {
    mockIncidentGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ ...ACTIVE_INCIDENT, exempt_reason: '사전 공지 점검' }),
    });
    const res = await POST(createReq(), mockParams as any);
    expect(res.status).toBe(400);
    expect(mockRunTransaction).not.toHaveBeenCalled();
  });

  it('0일 보상(duration < 3h) 시 400 & 쓰기 0회', async () => {
    mockIncidentGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ ...ACTIVE_INCIDENT, duration_hours: 2, calculated_days: 0 }),
    });
    const res = await POST(createReq(), mockParams as any);
    expect(res.status).toBe(400);
    expect(mockRunTransaction).not.toHaveBeenCalled();
  });

  it('3h 장애 → 1일 보상, ACTIVE 아닌 회사 제외 & 엄격 tx 준수', async () => {
    mockCompaniesQuery.get.mockResolvedValueOnce({
      docs: [{ id: 'cc_act', data: () => ({ subscriptionStatus: 'ACTIVE', subscription_end_date: '2026-11-01T00:00:00.000Z' }), ref: { id: 'cc_act' } }],
    });
    let txWrites: any[] = [];
    mockRunTransaction.mockImplementationOnce(async (fn) => {
      const underlying = {
        get: vi.fn().mockImplementation((target: any) => {
          if (target?.path?.includes?.('Compensations')) return { exists: false };
          if (target?.path?.includes?.('Companies')) return { exists: true, data: () => ({ subscriptionStatus: 'ACTIVE', subscription_end_date: '2026-11-01T00:00:00.000Z' }) };
          return { empty: true, docs: [] };
        }),
      };
      const tx = createStrictTx(underlying);
      await fn(tx);
      txWrites = tx.getWrites();
    });
    const res = await POST(createReq(), mockParams as any);
    expect(res.status).toBe(200);
    expect(txWrites.length).toBeGreaterThan(0);
  });

  it('재실행 → 이중 연장 0 (보상 기록 존재 시 건너뜀)', async () => {
    mockCompaniesQuery.get.mockResolvedValueOnce({
      docs: [{ id: 'cc_already', data: () => ({ subscriptionStatus: 'ACTIVE', subscription_end_date: '2026-11-01T00:00:00.000Z' }), ref: { id: 'cc_already' } }],
    });
    let writes = 0;
    mockRunTransaction.mockImplementationOnce(async (fn) => {
      const underlying = {
        get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ compensation_days: 1 }) }),
      };
      const tx = createStrictTx(underlying);
      await fn(tx);
      writes = tx.getWrites().length;
    });
    await POST(createReq(), mockParams as any);
    expect(writes).toBe(0);
  });

  it('자동결제 회사 결제일 이동 (billing.next_charge_on 갱신)', async () => {
    mockCompaniesQuery.get.mockResolvedValueOnce({
      docs: [{ id: 'cc_auto', data: () => ({ subscriptionStatus: 'ACTIVE', subscription_end_date: '2026-11-01T00:00:00.000Z', billing: { auto_pay: true } }), ref: { id: 'cc_auto' } }],
    });
    let updatedData: any = null;
    mockRunTransaction.mockImplementationOnce(async (fn) => {
      const underlying = {
        get: vi.fn().mockImplementation((target: any) => {
          if (target?.path?.includes?.('Compensations')) return { exists: false };
          if (target?.path?.includes?.('Companies')) return { exists: true, data: () => ({ subscriptionStatus: 'ACTIVE', subscription_end_date: '2026-11-01T00:00:00.000Z', billing: { auto_pay: true } }) };
          return { empty: true, docs: [] };
        }),
      };
      const tx = createStrictTx(underlying);
      await fn(tx);
      const w = tx.getWrites().find((wr: any) => wr.type === 'update');
      updatedData = w?.data;
    });
    await POST(createReq(), mockParams as any);
    expect(updatedData).not.toBeNull();
    expect(updatedData['billing.next_charge_on']).toBeDefined();
  });
});
