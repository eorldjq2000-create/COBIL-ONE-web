import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { AccountingMonthLockedError } from '@/lib/finance/monthLock';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkViewPermission: vi.fn(),
  runTransaction: vi.fn(),
  logWORMEvent: vi.fn(),
  assertMonthOpen: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkViewPermission: mocks.checkViewPermission,
}));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));
vi.mock('@/lib/finance/monthLock', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/finance/monthLock')>();
  return { ...actual, assertMonthOpen: mocks.assertMonthOpen };
});

interface MockDoc {
  id: string;
  data: () => Record<string, unknown>;
}

let mockExistingOpeningDocs: MockDoc[] = [];
let mockTxSet: ReturnType<typeof vi.fn>;

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: vi.fn().mockReturnValue({
      doc: vi.fn().mockReturnValue({
        collection: vi.fn().mockReturnValue({
          doc: vi.fn().mockImplementation((id?: string) => ({
            id: id || 'mock_opening_entry_id',
          })),
          where: vi.fn().mockReturnValue({
            get: vi.fn().mockImplementation(async () => ({
              forEach: (cb: (doc: MockDoc) => void) => mockExistingOpeningDocs.forEach(cb),
            })),
          }),
        }),
      }),
    }),
    runTransaction: mocks.runTransaction,
  },
}));

import { GET, POST } from './route';

describe('POST & GET /api/finance/opening-balance', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExistingOpeningDocs = [];
    mockTxSet = vi.fn();

    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.assertMonthOpen.mockResolvedValue(undefined);
    mocks.logWORMEvent.mockResolvedValue({ logId: 'w_1' });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'admin_1',
      userData: { company_code: 'COMP_A', role: 'admin' },
    });

    mocks.runTransaction.mockImplementation(async (cb: (tx: unknown) => Promise<unknown>) => {
      const mockTx = {
        get: vi.fn().mockImplementation(async () => ({
          forEach: (fn: (doc: MockDoc) => void) => mockExistingOpeningDocs.forEach(fn),
        })),
        set: mockTxSet,
      };
      return cb(mockTx);
    });
  });

  const createPostReq = (body: unknown) =>
    new NextRequest('http://localhost/api/finance/opening-balance', {
      method: 'POST',
      body: JSON.stringify(body),
    });

  it('무인증 요청 시 401 반환 및 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    const res = await POST(createPostReq({ base_date: '2025-12-31', lines: [] }));
    expect(res.status).toBe(401);
    expect(mockTxSet).not.toHaveBeenCalled();
  });

  it('직원(employee) 요청 시 403 거부 및 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'emp_1',
      userData: { company_code: 'COMP_A', role: 'employee' },
    });
    const res = await POST(createPostReq({
      base_date: '2025-12-31',
      lines: [{ account_code: '101', debit: 100000, credit: 0 }],
    }));
    expect(res.status).toBe(403);
    expect(mockTxSet).not.toHaveBeenCalled();
  });

  it('형식 오류(잘못된 날짜, 음수 금액 등) 시 400 반환', async () => {
    const res = await POST(createPostReq({
      base_date: '2025/12/31',
      lines: [{ account_code: '101', debit: -100, credit: 0 }],
    }));
    expect(res.status).toBe(400);
    expect(mockTxSet).not.toHaveBeenCalled();
  });

  it('중복: 이미 역분개되지 않은 기초잔액이 있으면 409 반환 및 쓰기 0회', async () => {
    mockExistingOpeningDocs = [
      {
        id: 'exist_opening_1',
        data: () => ({ status: 'POSTED', source: 'OPENING', reversed_by: null }),
      },
    ];

    const res = await POST(createPostReq({
      base_date: '2025-12-31',
      lines: [{ account_code: '101', debit: 500000, credit: 0 }],
      acknowledgeBalancingTo375: true, expectedBalancingAmount: 500000, expectedBalancingSide: 'credit',
    }));
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('OPENING_EXISTS');
    expect(mockTxSet).not.toHaveBeenCalled();
  });

  it('잠긴 달인 경우 409 반환 및 쓰기 0회', async () => {
    mocks.assertMonthOpen.mockRejectedValue(new AccountingMonthLockedError('2025-12'));
    const res = await POST(createPostReq({
      base_date: '2025-12-31',
      lines: [{ account_code: '101', debit: 500000, credit: 0 }],
      acknowledgeBalancingTo375: true, expectedBalancingAmount: 500000, expectedBalancingSide: 'credit',
    }));
    expect(res.status).toBe(409);
    expect(mockTxSet).not.toHaveBeenCalled();
  });

  it('정상: 375 차액 줄 자동 추가 및 전표 생성 완료', async () => {
    const res = await POST(createPostReq({
      base_date: '2025-12-31',
      lines: [
        { account_code: '101', debit: 1000000, credit: 0 },
        { account_code: '251', debit: 0, credit: 400000 },
      ],
      acknowledgeBalancingTo375: true, expectedBalancingAmount: 600000, expectedBalancingSide: 'credit',
    }));

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.entry_id).toBe('mock_opening_entry_id');
    expect(body.balancing_amount).toBe(600000);
    expect(body.balancing_side).toBe('credit');

    expect(mockTxSet).toHaveBeenCalledTimes(1);
    const [, savedDoc] = mockTxSet.mock.calls[0] as [unknown, Record<string, unknown>];
    expect(savedDoc.source).toBe('OPENING');
    expect(savedDoc.status).toBe('POSTED');
    expect(savedDoc.total_amount).toBe(1000000);
    expect(savedDoc.balancing_amount).toBe(600000);

    const lines = savedDoc.lines as Array<{ account_code: string; credit: number }>;
    const line375 = lines.find((l) => l.account_code === '375');
    expect(line375).toBeDefined();
    expect(line375?.credit).toBe(600000);

    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
  });

  it('GET: canViewFinance 권한 있는 사용자에게 현재 기초잔액 조회', async () => {
    mockExistingOpeningDocs = [
      {
        id: 'opening_001',
        data: () => ({
          status: 'POSTED',
          source: 'OPENING',
          total_amount: 1000000,
          date: '2025-12-31',
        }),
      },
    ];

    const req = new NextRequest('http://localhost/api/finance/opening-balance', { method: 'GET' });
    const res = await GET(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.exists).toBe(true);
    expect(body.entry.id).toBe('opening_001');
  });
});
