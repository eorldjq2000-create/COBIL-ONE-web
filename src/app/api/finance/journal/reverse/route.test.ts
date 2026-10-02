import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { AccountingMonthLockedError } from '@/lib/finance/monthLock';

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

describe('POST /api/finance/journal/reverse', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.assertMonthOpen.mockResolvedValue(undefined);
    mocks.logWORMEvent.mockResolvedValue({ logId: 'w_1', wormHash: 'hash_1' });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_1',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });

    mockTxSet = vi.fn();
    mockTxUpdate = vi.fn();
    mockOriginalExists = true;

    mockOriginalDoc = {
      status: 'POSTED',
      total_amount: 100000,
      description: '물품 구매',
      branch: 'HQ',
      client_id: 'cli_1',
      project_id: 'proj_1',
      version: 1,
      lines: [
        { account_code: '1010', debit: 100000, credit: 0, memo: '현금' },
        { account_code: '2010', debit: 0, credit: 100000, memo: '외상' },
      ],
    };

    mocks.runTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => {
      const mockTx = {
        get: vi.fn().mockResolvedValue({ exists: mockOriginalExists, data: () => mockOriginalDoc }),
        set: mockTxSet,
        update: mockTxUpdate,
      };
      return cb(mockTx);
    });
  });

  const createReq = (body: Record<string, unknown>) =>
    new NextRequest('http://localhost/api/finance/journal/reverse', {
      method: 'POST',
      body: JSON.stringify(body),
    });

  it('정상: 새 전표 차대 반대 생성 및 원전표에 reversed_by 표시', async () => {
    const res = await POST(createReq({ entryId: 'j_001', reason: '오입력 취소' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.reversal_entry_id).toBe('mock_generated_reversal_id');

    expect(mockTxSet).toHaveBeenCalledTimes(1);
    const [, reversalDoc] = mockTxSet.mock.calls[0] as [unknown, Record<string, unknown>];
    expect(reversalDoc.status).toBe('POSTED');
    expect(reversalDoc.source).toBe('REVERSAL');
    expect(reversalDoc.reverse_of).toBe('j_001');
    expect(reversalDoc.reversal_reason).toBe('오입력 취소');
    expect(reversalDoc.lines).toEqual([
      { account_code: '1010', debit: 0, credit: 100000, memo: '현금', account_name: null },
      { account_code: '2010', debit: 100000, credit: 0, memo: '외상', account_name: null },
    ]);

    expect(mockTxUpdate).toHaveBeenCalledTimes(1);
    const [, originalUpdate] = mockTxUpdate.mock.calls[0] as [unknown, Record<string, unknown>];
    expect(originalUpdate.reversed_by).toBe('mock_generated_reversal_id');
    expect(originalUpdate.reversed_reason).toBe('오입력 취소');
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
  });

  it('DRAFT 상태 전표는 409 반환 및 쓰기 0회', async () => {
    mockOriginalDoc = { ...mockOriginalDoc, status: 'DRAFT' };
    const res = await POST(createReq({ entryId: 'j_001', reason: '사유' }));
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('NOT_POSTED');
    expect(mockTxSet).not.toHaveBeenCalled();
    expect(mockTxUpdate).not.toHaveBeenCalled();
  });

  it('중복: 이미 역분개된 전표(reversed_by 존재)는 409 반환 및 쓰기 0회', async () => {
    mockOriginalDoc = { ...mockOriginalDoc, reversed_by: 'already_rev_id' };
    const res = await POST(createReq({ entryId: 'j_001', reason: '사유' }));
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('ALREADY_REVERSED');
    expect(mockTxSet).not.toHaveBeenCalled();
    expect(mockTxUpdate).not.toHaveBeenCalled();
  });

  it('권한 없는 사용자(canWriteFinance 없음)는 403 거부 및 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'emp_01',
      userData: { company_code: 'COMP_A', role: 'employee' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await POST(createReq({ entryId: 'j_001', reason: '사유' }));
    expect(res.status).toBe(403);
    expect(mocks.runTransaction).not.toHaveBeenCalled();
    expect(mockTxSet).not.toHaveBeenCalled();
  });

  it('잠긴 달(오늘)에 역분개 시도 시 409 반환 및 쓰기 0회', async () => {
    mocks.assertMonthOpen.mockRejectedValue(new AccountingMonthLockedError('2026-10'));
    const res = await POST(createReq({ entryId: 'j_001', reason: '사유' }));
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('ACCOUNTING_MONTH_LOCKED');
    expect(mockTxSet).not.toHaveBeenCalled();
    expect(mockTxUpdate).not.toHaveBeenCalled();
  });

  it('전표 미존재(다른 회사 전표 ID) 시 404 반환 및 쓰기 0회', async () => {
    mockOriginalExists = false;
    const res = await POST(createReq({ entryId: 'other_comp_entry', reason: '사유' }));
    expect(res.status).toBe(404);
    expect(mockTxSet).not.toHaveBeenCalled();
    expect(mockTxUpdate).not.toHaveBeenCalled();
  });
});
