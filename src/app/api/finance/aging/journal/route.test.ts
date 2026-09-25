import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
  isAllowedOrigin: vi.fn(() => true),
  mockCompanyDoc: { collection: vi.fn() },
  mockDb: { collection: vi.fn(), runTransaction: vi.fn() },
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/security/originGuard', () => ({ isAllowedOrigin: mocks.isAllowedOrigin }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('POST /api/finance/aging/journal', () => {
  let mockSets: any[];
  let idempotencyMap: Map<string, any>;
  let journalEntries: any[];
  let ordersList: any[];
  let collectionsList: any[];
  let existingJournals: any[];
  let hasWritten: boolean;

  const createReq = (body: any, headers?: Record<string, string>) =>
    new NextRequest('http://localhost:3000/api/finance/aging/journal', {
      method: 'POST', headers, body: JSON.stringify(body),
    });

  beforeEach(() => {
    vi.clearAllMocks();
    mockSets = [];
    idempotencyMap = new Map();
    journalEntries = [];
    ordersList = [];
    collectionsList = [];
    existingJournals = [];
    hasWritten = false;

    mocks.getAdminDb.mockReturnValue(mocks.mockDb);
    mocks.mockDb.collection.mockImplementation((n: string) => n === 'Companies' ? { doc: vi.fn(() => mocks.mockCompanyDoc) } : {});
    mocks.mockCompanyDoc.collection.mockImplementation((coll: string) => {
      if (coll === 'SalesOrders') return { get: vi.fn(async () => ({ docs: ordersList.map((o) => ({ id: o.id, data: () => o })) })) };
      if (coll === 'Collections') return { get: vi.fn(async () => ({ docs: collectionsList.map((c) => ({ id: c.id, data: () => c })) })) };
      if (coll === 'FinanceLocks') return { doc: vi.fn((id: string) => ({ id, collectionName: 'FinanceLocks' })) };
      if (coll === 'JournalEntries') return {
        where: vi.fn(() => ({ collectionName: 'JournalEntriesQuery', get: vi.fn(async () => ({ docs: existingJournals.map((j) => ({ id: j.id, data: () => j })) })) })),
        doc: vi.fn((id?: string) => ({ id: id || `journal_${Math.random().toString(36).substring(2, 9)}`, collectionName: 'JournalEntries' })),
      };
      if (coll === 'System_Idempotency_Logs') return {
        doc: vi.fn((id: string) => ({ id, collectionName: 'System_Idempotency_Logs', get: vi.fn(async () => ({ exists: idempotencyMap.has(id), data: () => idempotencyMap.get(id) })) })),
      };
      return { doc: vi.fn(() => ({})) };
    });

    mocks.mockDb.runTransaction.mockImplementation(async (cb: (t: any) => Promise<any>) => {
      const tx = {
        get: vi.fn(async (ref: any) => {
          if (hasWritten) throw new Error('Transaction get called after write violation');
          if (ref.collectionName === 'System_Idempotency_Logs') return { exists: idempotencyMap.has(ref.id), data: () => idempotencyMap.get(ref.id) };
          if (ref.collectionName === 'FinanceLocks') return { exists: false, data: () => undefined };
          if (ref.collectionName === 'JournalEntriesQuery' || typeof ref.get === 'function') return { docs: existingJournals.map((j) => ({ id: j.id, data: () => j })) };
          return { exists: false, data: () => undefined };
        }),
        set: vi.fn((ref: any, data: any) => {
          hasWritten = true;
          mockSets.push({ ref, data });
          if (ref.collectionName === 'System_Idempotency_Logs') idempotencyMap.set(ref.id, data);
          else if (ref.collectionName === 'JournalEntries') { journalEntries.push({ id: ref.id, ...data }); existingJournals.push({ id: ref.id, ...data }); }
        }),
      };
      return cb(tx);
    });
  });

  it('rejects unauthenticated requests with 401', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(createReq({ totalAllowance: 100000 }));
    expect(res.status).toBe(401);
  });

  it('rejects users without canWriteFinance permission with 403', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_staff', userData: { company_code: 'COMPANY_A', role: 'staff' } });
    mocks.checkWritePermission.mockResolvedValue(false);
    const res = await POST(createReq({ totalAllowance: 100000 }, { 'Idempotency-Key': 'key-aging-001' }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain('canWriteFinance');
  });

  it('Idempotency-Key 헤더 누락 시 400 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_finance', userData: { company_code: 'COMPANY_A', role: 'manager' } });
    mocks.checkWritePermission.mockResolvedValue(true);
    const res = await POST(createReq({ totalAllowance: 100000 }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('Idempotency-Key');
  });

  it('클라 금액 무시하고 서버 계산액으로 JournalEntries에 DRAFT 전표 생성 (차변 835, 대변 109)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_finance', userData: { company_code: 'COMPANY_A', role: 'master' } });
    ordersList = [{ id: 'ord_1', client_name: '고객X', total_amount: 1000000, due_date: '2026-05-01' }];
    const res = await POST(createReq({ totalAllowance: 50000 }, { 'Idempotency-Key': 'key-aging-test-01' }));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.amount).toBe(1000000);
    expect(journalEntries).toHaveLength(1);
    const entry = journalEntries[0];
    expect(entry.type).toBe('MANUAL');
    expect(entry.status).toBe('DRAFT');
    expect(entry.source).toBe('BAD_DEBT_ALLOWANCE');
    expect(entry.total_amount).toBe(1000000);
    expect(entry.lines).toHaveLength(2);

    const debitLine = entry.lines.find((l: any) => l.account_code === '835');
    const creditLine = entry.lines.find((l: any) => l.account_code === '109');
    expect(debitLine).toEqual(expect.objectContaining({ account_name: '대손상각비', debit: 1000000, credit: 0 }));
    expect(creditLine).toEqual(expect.objectContaining({ account_name: '대손충당금', credit: 1000000, debit: 0 }));
    const journalCollectionCalls = mocks.mockCompanyDoc.collection.mock.calls.map((c) => c[0]);
    expect(journalCollectionCalls).not.toContain('Journals');
    expect(journalCollectionCalls).toContain('JournalEntries');
  });

  it('기설정 충당금 차감: 목표 100만 - 기설정 40만 = 추가액 60만원 전표 기안', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_finance', userData: { company_code: 'COMPANY_A', role: 'master' } });
    ordersList = [{ id: 'ord_1', client_name: '고객X', total_amount: 1000000, due_date: '2026-05-01' }];
    existingJournals = [{ id: 'j_prev', source: 'BAD_DEBT_ALLOWANCE', status: 'POSTED', lines: [{ account_code: '835', debit: 400000, credit: 0 }, { account_code: '109', debit: 0, credit: 400000 }] }];
    const res = await POST(createReq({}, { 'Idempotency-Key': 'key-aging-test-deduct' }));
    expect(res.status).toBe(200);
    expect((await res.json()).amount).toBe(600000);
    expect(journalEntries[0].total_amount).toBe(600000);
  });

  it('추가액이 0 이하인 경우 409 반환 및 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_finance', userData: { company_code: 'COMPANY_A', role: 'master' } });
    ordersList = [{ id: 'ord_1', client_name: '고객X', total_amount: 1000000, due_date: '2026-05-01' }];
    existingJournals = [{ id: 'j_full', source: 'BAD_DEBT_ALLOWANCE', status: 'POSTED', lines: [{ account_code: '835', debit: 1000000, credit: 0 }, { account_code: '109', debit: 0, credit: 1000000 }] }];
    const res = await POST(createReq({}, { 'Idempotency-Key': 'key-aging-test-zero' }));
    expect(res.status).toBe(409);
    expect(journalEntries).toHaveLength(0);
    expect(mockSets).toHaveLength(0);
  });

  it('reason이 200자 초과이거나 문자열이 아니면 400 반환', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_finance', userData: { company_code: 'COMPANY_A', role: 'master' } });
    const longReason = 'a'.repeat(201);
    const res = await POST(createReq({ reason: longReason }, { 'Idempotency-Key': 'key-aging-reason-test' }));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('200자');
  });

  it('같은 키 재요청 → 첫 전표 id·쓰기 0(추가액 0 상황에서도 409 아님)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_finance', userData: { company_code: 'COMPANY_A', role: 'master' } });
    ordersList = [{ id: 'ord_1', client_name: '고객X', total_amount: 1000000, due_date: '2026-05-01' }];

    const res1 = await POST(createReq({ reason: '정상 기안' }, { 'Idempotency-Key': 'key-aging-retry-01' }));
    expect(res1.status).toBe(200);
    const body1 = await res1.json();
    const firstJournalId = body1.id;
    expect(journalEntries).toHaveLength(1);
    expect(mockSets).toHaveLength(3);

    existingJournals = [{ id: firstJournalId, source: 'BAD_DEBT_ALLOWANCE', status: 'DRAFT', lines: [{ account_code: '835', debit: 1000000, credit: 0 }, { account_code: '109', debit: 0, credit: 1000000 }] }];

    const res2 = await POST(createReq({ reason: '중복 재요청' }, { 'Idempotency-Key': 'key-aging-retry-01' }));
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.id).toBe(firstJournalId);
    expect(body2.idempotent).toBe(true);
    expect(journalEntries).toHaveLength(1);
    expect(mockSets).toHaveLength(3);
  });

  it('동시 2건(트랜잭션 목 직렬화) → 전표 1건·두 번째 409', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_finance', userData: { company_code: 'COMPANY_A', role: 'master' } });
    ordersList = [{ id: 'ord_1', client_name: '고객X', total_amount: 1000000, due_date: '2026-05-01' }];

    hasWritten = false;
    const res1 = await POST(createReq({ reason: '동시 요청 1' }, { 'Idempotency-Key': 'key-concurrent-01' }));
    expect(res1.status).toBe(200);
    expect((await res1.json()).success).toBe(true);
    expect(journalEntries).toHaveLength(1);

    hasWritten = false;
    const res2 = await POST(createReq({ reason: '동시 요청 2' }, { 'Idempotency-Key': 'key-concurrent-02' }));
    expect(res2.status).toBe(409);
    expect((await res2.json()).error).toContain('추가로 설정할 대손충당금이 없습니다');
    expect(journalEntries).toHaveLength(1);
  });
});
