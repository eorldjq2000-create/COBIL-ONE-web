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
    where: vi.fn().mockReturnThis(), orderBy: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(), startAfter: vi.fn().mockReturnThis(), get: vi.fn(),
  },
  mockCompDoc: vi.fn((id?: string) => ({ path: `Incidents/inc_1/Compensations/${id || 'cc'}`, get: vi.fn().mockResolvedValue({ exists: false }) })),
  mockCompanyDoc: vi.fn((id?: string) => ({ path: `Companies/${id || 'cc'}`, get: vi.fn().mockResolvedValue({ exists: true, data: () => ({}) }) })),
  mockUsersQuery: { where: vi.fn().mockReturnThis(), limit: vi.fn().mockReturnThis(), get: vi.fn().mockResolvedValue({ empty: true, docs: [] }) },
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
  title: 'DB 장애', started_at: '2026-10-06T10:00:00.000Z', ended_at: '2026-10-06T13:00:00.000Z',
  duration_hours: 3, exempt_reason: null, calculated_days: 1, status: 'REGISTERED',
};

const createReq = (body?: any) =>
  new NextRequest('http://localhost:3000/api/admin/incidents/inc_1/compensate', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : JSON.stringify({}),
  });

const mockParams = { params: Promise.resolve({ id: 'inc_1' }) };

describe('POST /api/admin/incidents/[id]/compensate - Date type & error handling', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue(DEFAULT_ADMIN as any);
    mockIncidentGet.mockResolvedValue({ exists: true, data: () => ACTIVE_INCIDENT });
    mockPolicyGet.mockResolvedValue({ exists: false, data: () => ({}) });
    mockCompaniesQuery.get.mockResolvedValue({ docs: [] });
    mockRunTransaction.mockImplementation(async (fn) => {
      const tx = createStrictTx();
      return await fn(tx);
    });
  });

  it('보상 1건 → 회사·master사용자·보상기록 만료일이 모두 Date 객체', async () => {
    mockCompaniesQuery.get.mockResolvedValueOnce({
      docs: [{ id: 'cc_1', data: () => ({ subscriptionStatus: 'ACTIVE', subscription_end_date: '2026-11-01T00:00:00.000Z' }), ref: { id: 'cc_1' } }],
    });
    let txWrites: any[] = [];
    mockRunTransaction.mockImplementationOnce(async (fn) => {
      const underlying = {
        get: vi.fn().mockImplementation((target: any) => {
          if (target?.path?.includes?.('Compensations')) return { exists: false };
          if (target?.path?.includes?.('Companies')) return { exists: true, data: () => ({ subscriptionStatus: 'ACTIVE', subscription_end_date: '2026-11-01T00:00:00.000Z' }) };
          return { empty: false, docs: [{ ref: { id: 'user_master', path: 'Users/user_master' } }] };
        }),
      };
      const tx = createStrictTx(underlying);
      const result = await fn(tx);
      txWrites = tx.getWrites();
      return result;
    });

    const res = await POST(createReq(), mockParams as any);
    expect(res.status).toBe(200);

    const compUpdate = txWrites.find((w) => w.type === 'update' && w.ref?.path?.includes('Companies'));
    expect(compUpdate.data.subscription_end_date instanceof Date).toBe(true);
    expect(typeof compUpdate.data.subscription_end_date).not.toBe('string');

    const userUpdate = txWrites.find((w) => w.type === 'update' && w.ref?.path?.includes('Users'));
    expect(userUpdate.data.subscription_end_date instanceof Date).toBe(true);
    expect(typeof userUpdate.data.subscription_end_date).not.toBe('string');

    const compSet = txWrites.find((w) => w.type === 'set' && w.ref?.path?.includes('Compensations'));
    expect(compSet.data.new_end_date instanceof Date).toBe(true);
    expect(typeof compSet.data.new_end_date).not.toBe('string');
  });

  it('자동결제 회사 → billing.next_charge_on 은 YYYY-MM-DD 문자열', async () => {
    mockCompaniesQuery.get.mockResolvedValueOnce({
      docs: [{ id: 'cc_auto', data: () => ({ subscriptionStatus: 'ACTIVE', subscription_end_date: '2026-11-01T00:00:00.000Z', billing: { auto_pay: true } }), ref: { id: 'cc_auto' } }],
    });
    let compUpdate: any = null;
    mockRunTransaction.mockImplementationOnce(async (fn) => {
      const underlying = {
        get: vi.fn().mockImplementation((target: any) => {
          if (target?.path?.includes?.('Compensations')) return { exists: false };
          if (target?.path?.includes?.('Companies')) return { exists: true, data: () => ({ subscriptionStatus: 'ACTIVE', subscription_end_date: '2026-11-01T00:00:00.000Z', billing: { auto_pay: true } }) };
          return { empty: true, docs: [] };
        }),
      };
      const tx = createStrictTx(underlying);
      const result = await fn(tx);
      compUpdate = tx.getWrites().find((w: any) => w.type === 'update' && w.ref?.path?.includes('Companies'));
      return result;
    });

    const res = await POST(createReq(), mockParams as any);
    expect(res.status).toBe(200);
    expect(typeof compUpdate.data['billing.next_charge_on']).toBe('string');
    expect(compUpdate.data['billing.next_charge_on']).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('트랜잭션 콜백이 false 를 내는 경우 → 응답 compensated 0, skipped 1', async () => {
    mockCompaniesQuery.get.mockResolvedValueOnce({
      docs: [{ id: 'cc_exist', data: () => ({ subscriptionStatus: 'ACTIVE', subscription_end_date: '2026-11-01T00:00:00.000Z' }), ref: { id: 'cc_exist' } }],
    });
    mockRunTransaction.mockImplementationOnce(async (fn) => {
      const underlying = { get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ compensation_days: 1 }) }) };
      const tx = createStrictTx(underlying);
      return await fn(tx);
    });

    const res = await POST(createReq(), mockParams as any);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.compensated).toBe(0);
    expect(body.skipped).toBe(1);
  });

  it('Firestore 오류 throw → 500, 응답 본문에 오류 원문 문자열 미노출', async () => {
    mockIncidentGet.mockRejectedValueOnce(new Error('SENSITIVE_FIRESTORE_INTERNAL_CRASH_INFO'));
    const res = await POST(createReq(), mockParams as any);
    expect(res.status).toBe(500);
    const body = await res.json();
    expect(body.error).toBe('INTERNAL_ERROR: Failed to compensate incident.');
    expect(JSON.stringify(body)).not.toContain('SENSITIVE_FIRESTORE_INTERNAL_CRASH_INFO');
  });

  it('응답에 remaining 키 없음', async () => {
    mockCompaniesQuery.get.mockResolvedValueOnce({
      docs: [{ id: 'cc_rem', data: () => ({ subscriptionStatus: 'ACTIVE', subscription_end_date: '2026-11-01T00:00:00.000Z' }), ref: { id: 'cc_rem' } }],
    });
    mockRunTransaction.mockImplementationOnce(async (fn) => {
      const underlying = {
        get: vi.fn().mockImplementation((target: any) => {
          if (target?.path?.includes?.('Compensations')) return { exists: false };
          if (target?.path?.includes?.('Companies')) return { exists: true, data: () => ({ subscriptionStatus: 'ACTIVE', subscription_end_date: '2026-11-01T00:00:00.000Z' }) };
          return { empty: true, docs: [] };
        }),
      };
      const tx = createStrictTx(underlying);
      return await fn(tx);
    });

    const res = await POST(createReq(), mockParams as any);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).not.toHaveProperty('remaining');
    expect('remaining' in body).toBe(false);
  });
});
