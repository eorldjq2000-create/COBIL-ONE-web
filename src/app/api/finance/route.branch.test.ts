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

describe('finance/route branch isolation', () => {
  let mockSets: any[];
  let journalEntries: any[];

  const createReq = (action: string, payload: any, headers?: Record<string, string>) =>
    new NextRequest('http://localhost:3000/api/finance', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'key-fin-branch-1', ...headers },
      body: JSON.stringify({ action, payload }),
    });

  const depPayload = {
    cost: 10000000,
    salvage: 0,
    life: 5,
    currentYear: 1,
    bookValuePrev: 10000000,
    method: 'DECLINING_BALANCE',
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mockSets = [];
    journalEntries = [];
    mocks.checkWritePermission.mockResolvedValue(true);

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
        get: vi.fn(async () => ({ exists: false, data: () => undefined })),
        set: vi.fn((ref: any, data: any) => {
          mockSets.push({ ref, data });
          if (ref.collectionName === 'JournalEntries') journalEntries.push(data);
        }),
      };
      return cb(tx);
    });
  });

  it('(a) 작성자 branch_uid B1 -> JournalEntries에 B1 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_b1',
      userData: { company_code: 'COMPANY_A', role: 'admin', branch_uid: 'B1' },
    });

    const res = await POST(createReq('DEPRECIATE_POST', depPayload));
    expect(res.status).toBe(200);

    expect(journalEntries.length).toBe(1);
    expect(journalEntries[0].branch_uid).toBe('B1');
    expect(journalEntries[0]).toEqual({
      type: 'MANUAL',
      date: expect.any(String),
      description: expect.stringContaining('감가상각'),
      total_amount: expect.any(Number),
      lines: [
        { account_code: '818', account_name: '감가상각비', debit: expect.any(Number), credit: 0 },
        { account_code: '213', account_name: '감가상각누계액', debit: 0, credit: expect.any(Number) },
      ],
      status: 'DRAFT',
      source: 'DEPRECIATION',
      created_by: 'user_b1',
      created_at: 'server-timestamp',
      branch_uid: 'B1',
    });
  });

  it('(b) 작성자 지점 없음 -> HQ 기록', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_hq',
      userData: { company_code: 'COMPANY_A', role: 'admin' },
    });

    const res = await POST(createReq('DEPRECIATE_POST', depPayload));
    expect(res.status).toBe(200);

    expect(journalEntries.length).toBe(1);
    expect(journalEntries[0].branch_uid).toBe('HQ');
  });

  it('(c) payload branch_uid X 위조 시도 -> 무시', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_b2',
      userData: { company_code: 'COMPANY_A', role: 'admin', branch_uid: 'B2' },
    });

    const res = await POST(createReq('DEPRECIATE_POST', { ...depPayload, branch_uid: 'X_HACK' }));
    expect(res.status).toBe(200);

    expect(journalEntries.length).toBe(1);
    expect(journalEntries[0].branch_uid).toBe('B2');
  });

  it('(f) 기존 거절 (권한 없음) -> 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_staff',
      userData: { company_code: 'COMPANY_A', role: 'staff' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(createReq('DEPRECIATE_POST', depPayload));
    expect(res.status).toBe(403);
    expect(mockSets.length).toBe(0);
  });
});
