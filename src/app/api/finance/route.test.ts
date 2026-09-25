import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  mockDb: { collection: vi.fn(), runTransaction: vi.fn() },
  mockCompanyDoc: { collection: vi.fn() },
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(() => mocks.mockDb) }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('POST /api/finance', () => {
  let mockSets: any[];
  let idempotencyMap: Map<string, any>;
  let journalEntries: any[];
  let hasWritten: boolean;

  const createReq = (action: string, payload: any, headers?: Record<string, string>) =>
    new NextRequest('http://localhost:3000/api/finance', {
      method: 'POST',
      headers,
      body: JSON.stringify({ action, payload }),
    });

  beforeEach(() => {
    vi.clearAllMocks();
    mockSets = [];
    idempotencyMap = new Map();
    journalEntries = [];
    hasWritten = false;

    mocks.mockDb.collection.mockImplementation((name: string) =>
      name === 'Companies' ? { doc: vi.fn(() => mocks.mockCompanyDoc) } : {}
    );
    mocks.mockCompanyDoc.collection.mockImplementation((collName: string) => ({
      doc: vi.fn((id?: string) => ({
        id: id || `doc_${Math.random().toString(36).substring(2, 9)}`,
        collectionName: collName,
      })),
    }));

    mocks.mockDb.runTransaction.mockImplementation(async (cb: (t: any) => Promise<any>) => {
      const tx = {
        get: vi.fn(async (ref: any) => {
          if (hasWritten) throw new Error('Transaction get called after write violation');
          if (ref.collectionName === 'System_Idempotency_Logs') {
            const data = idempotencyMap.get(ref.id);
            return { exists: !!data, data: () => data };
          }
          return { exists: false, data: () => undefined };
        }),
        set: vi.fn((ref: any, data: any) => {
          hasWritten = true;
          mockSets.push({ ref, data });
          if (ref.collectionName === 'System_Idempotency_Logs') idempotencyMap.set(ref.id, data);
          else if (ref.collectionName === 'JournalEntries') journalEntries.push({ id: ref.id, ...data });
        }),
      };
      return cb(tx);
    });
  });

  it('권한 없음: canWriteFinance 권한 없으면 403 거부 및 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user_staff', userData: { company_code: 'COMP_001', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(createReq('DEPRECIATE_DOUBLE_CHECK', {
      cost: 10000000, salvage: 1000, life: 5, currentYear: 1, bookValuePrev: 10000000, clientCalculated: 4510000,
    }));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('canWriteFinance');
    expect(mockSets.length).toBe(0);
  });

  it('DEPRECIATE_DOUBLE_CHECK: 검증만 수행하고 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user_fin', userData: { company_code: 'COMP_001', role: 'manager' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const res = await POST(createReq('DEPRECIATE_DOUBLE_CHECK', {
      cost: 10000000, salvage: 1000, life: 5, currentYear: 1, bookValuePrev: 10000000, clientCalculated: 4510000,
    }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.verifiedAmount).toBe(4510000);
    expect(body.rate).toBe(0.451);
    expect(mockSets.length).toBe(0);
  });

  it('DEPRECIATE_POST: Idempotency-Key 헤더 누락 시 400 반환', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user_fin', userData: { company_code: 'COMP_001', role: 'manager' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const res = await POST(createReq('DEPRECIATE_POST', {
      cost: 10000000, salvage: 1000, life: 5, currentYear: 1, bookValuePrev: 10000000,
    }));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('Idempotency-Key');
    expect(mockSets.length).toBe(0);
  });

  it('DEPRECIATE_POST: 전표 lines 차변 818 / 대변 213 차대 일치 및 멱등 로그 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user_fin', userData: { company_code: 'COMP_001', role: 'manager' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const res = await POST(createReq('DEPRECIATE_POST', {
      cost: 10000000, salvage: 1000, life: 5, currentYear: 1, bookValuePrev: 10000000,
    }, { 'Idempotency-Key': 'key-dep-2026-001' }));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.journal_entry_id).toBeDefined();

    expect(journalEntries.length).toBe(1);
    const entry = journalEntries[0];
    expect(entry.type).toBe('MANUAL');
    expect(entry.status).toBe('DRAFT');
    expect(entry.source).toBe('DEPRECIATION');
    expect(entry.total_amount).toBe(4510000);
    expect(entry.lines).toHaveLength(2);
    expect(entry.lines.find((l: any) => l.account_code === '818')).toEqual(expect.objectContaining({ debit: 4510000, credit: 0 }));
    expect(entry.lines.find((l: any) => l.account_code === '213')).toEqual(expect.objectContaining({ credit: 4510000, debit: 0 }));
    expect(idempotencyMap.has('key-dep-2026-001')).toBe(true);
  });

  it('DEPRECIATE_POST: 동일 Idempotency-Key 재요청 시 기존 전표 반환 및 새 전표 생성 0건', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user_fin', userData: { company_code: 'COMP_001', role: 'manager' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    const reqData = { cost: 10000000, salvage: 1000, life: 5, currentYear: 1 };
    const res1 = await POST(createReq('DEPRECIATE_POST', reqData, { 'Idempotency-Key': 'key-idempotent-repeat' }));
    const body1 = await res1.json();
    expect(res1.status).toBe(200);
    expect(journalEntries.length).toBe(1);

    hasWritten = false;
    const res2 = await POST(createReq('DEPRECIATE_POST', reqData, { 'Idempotency-Key': 'key-idempotent-repeat' }));
    const body2 = await res2.json();
    expect(res2.status).toBe(200);
    expect(body2.journal_entry_id).toBe(body1.journal_entry_id);
    expect(body2.idempotent).toBe(true);
    expect(journalEntries.length).toBe(1);
  });

  it('PROCESS_IFRS18_CLASSIFY: 분류 결과만 반환하고 전표 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user_fin', userData: { company_code: 'COMP_001', role: 'master' },
    });

    const res = await POST(createReq('PROCESS_IFRS18_CLASSIFY', { relationType: 'Associate' }));
    expect(res.status).toBe(200);
    expect((await res.json()).assignedCategory).toBe('INVESTMENT');
    expect(mockSets.length).toBe(0);
  });

  it('DEPRECIATE_POST: IMMEDIATE 모드에서는 감가상각 전표가 POSTED로 등록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user_fin', userData: { company_code: 'COMP_001', role: 'manager' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    mocks.mockCompanyDoc.collection.mockImplementation((collName: string) => ({
      doc: vi.fn((id?: string) => collName === 'config'
        ? { get: vi.fn().mockResolvedValue({ exists: true, data: () => ({ posting_mode: 'IMMEDIATE' }) }) }
        : { id: id || 'doc_mock', collectionName: collName }),
    }));

    const res = await POST(createReq('DEPRECIATE_POST', {
      cost: 10000000, salvage: 1000, life: 5, currentYear: 1, bookValuePrev: 10000000,
    }, { 'Idempotency-Key': 'key-dep-immediate' }));

    expect(res.status).toBe(200);
    expect(journalEntries.length).toBe(1);
    expect(journalEntries[0].status).toBe('POSTED');
  });
});
