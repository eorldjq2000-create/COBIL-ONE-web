import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  runTransaction: vi.fn(),
  logWORMEvent: vi.fn(),
  assertMonthOpen: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));
vi.mock('@/lib/finance/monthLock', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/finance/monthLock')>();
  return { ...actual, assertMonthOpen: mocks.assertMonthOpen };
});

let mockOriginalDoc: Record<string, unknown> | null = null;
let mockOriginalExists = true;
let mockTxSet: ReturnType<typeof vi.fn>;
let mockTxUpdate: ReturnType<typeof vi.fn>;

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: vi.fn().mockReturnValue({
      doc: vi.fn().mockReturnValue({
        collection: vi.fn().mockReturnValue({
          doc: vi.fn().mockImplementation((docId?: string) => ({
            id: docId || 'mock_generated_reversal_id',
          })),
        }),
      }),
    }),
    runTransaction: mocks.runTransaction,
  },
}));

import { POST } from './route';

const createReq = (body: Record<string, unknown>) =>
  new NextRequest('http://localhost:3000/api/finance/journal/reverse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

describe('journal/reverse branch isolation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.assertMonthOpen.mockResolvedValue(undefined);
    mocks.logWORMEvent.mockResolvedValue({ logId: 'w_1', wormHash: 'hash_1' });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_1',
      userData: { company_code: 'COMP_A', role: 'admin', branch_uid: 'B1' },
    });

    mockTxSet = vi.fn();
    mockTxUpdate = vi.fn();
    mockOriginalExists = true;

    mockOriginalDoc = {
      status: 'POSTED',
      total_amount: 100000,
      date: '2026-09-01',
      description: '원본 전표',
      lines: [
        { account_code: '101', debit: 100000, credit: 0 },
        { account_code: '253', debit: 0, credit: 100000 },
      ],
      version: 1,
    };

    mocks.runTransaction.mockImplementation(async (cb: (tx: any) => Promise<unknown>) => {
      const tx = {
        get: vi.fn().mockResolvedValue({
          exists: mockOriginalExists,
          data: () => mockOriginalDoc,
        }),
        set: mockTxSet,
        update: mockTxUpdate,
      };
      return cb(tx);
    });
  });

  it('(d) 원천 전표 branch_uid B1 -> 역분개 전표에 B1 전파', async () => {
    mockOriginalDoc!.branch_uid = 'B1';

    const res = await POST(createReq({ entryId: 'orig_1', reason: '착오 분개' }));
    expect(res.status).toBe(200);

    expect(mockTxSet).toHaveBeenCalledTimes(1);
    const [, savedDoc] = mockTxSet.mock.calls[0];
    expect(savedDoc.branch_uid).toBe('B1');
    expect(savedDoc).toEqual(expect.objectContaining({
      type: 'MANUAL',
      date: expect.any(String),
      total_amount: 100000,
      description: '[역분개] 원본 전표',
      status: 'POSTED',
      source: 'REVERSAL',
      reverse_of: 'orig_1',
      reversal_reason: '착오 분개',
      id: 'mock_generated_reversal_id',
      created_by: 'user_1',
      creator_name: '시스템',
      company_code: 'COMP_A',
      version: 1,
      branch_uid: 'B1',
    }));
  });

  it('(b) 원천 전표 branch_uid 없음 -> 작성자 지점 적용', async () => {
    delete mockOriginalDoc!.branch_uid;
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_1',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });

    const res = await POST(createReq({ entryId: 'orig_1', reason: '착오 분개' }));
    expect(res.status).toBe(200);

    expect(mockTxSet).toHaveBeenCalledTimes(1);
    const [, savedDoc] = mockTxSet.mock.calls[0];
    expect(savedDoc.branch_uid).toBe('HQ');
  });

  it('(c) payload branch_uid X 위조 시도 -> 무시', async () => {
    mockOriginalDoc!.branch_uid = 'B2';

    const res = await POST(createReq({ entryId: 'orig_1', reason: '착오 분개', branch_uid: 'X_HACK' }));
    expect(res.status).toBe(200);

    expect(mockTxSet).toHaveBeenCalledTimes(1);
    const [, savedDoc] = mockTxSet.mock.calls[0];
    expect(savedDoc.branch_uid).toBe('B2');
  });

  it('(f) 기존 거절 (DRAFT 상태) -> 쓰기 0회', async () => {
    mockOriginalDoc!.status = 'DRAFT';

    const res = await POST(createReq({ entryId: 'orig_1', reason: '착오 분개' }));
    expect(res.status).toBe(409);
    expect(mockTxSet).toHaveBeenCalledTimes(0);
  });
});
