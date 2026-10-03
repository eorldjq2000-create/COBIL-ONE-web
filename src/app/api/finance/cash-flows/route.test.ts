import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  checkViewPermission: vi.fn(),
  runTransaction: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions/serverPermissions', () => ({
  checkWritePermission: mocks.checkWritePermission,
  checkViewPermission: mocks.checkViewPermission,
}));

interface MockDoc {
  id: string;
  data: () => Record<string, unknown>;
}

let mockOpeningDocs: MockDoc[] = [];
let mockIdemDocs: Map<string, Record<string, unknown>> = new Map();
const mockTxSet = vi.fn();

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: vi.fn().mockImplementation((col: string) => {
      if (col === 'IdempotencyKeys') return { doc: vi.fn((id: string) => ({ id })) };
      if (col === 'Companies') {
        return {
          doc: vi.fn((company_code: string) => ({
            id: company_code,
            collection: vi.fn((subCol: string) => {
              if (subCol === 'JournalEntries') {
                return { where: vi.fn().mockReturnValue({ get: async () => ({ forEach: (cb: (d: MockDoc) => void) => mockOpeningDocs.forEach(cb) }) }) };
              }
              return { doc: vi.fn((id?: string) => ({ id: id || 'mock_flow_id_123' })) };
            }),
          })),
        };
      }
      return { doc: vi.fn().mockReturnValue({ id: 'dummy' }) };
    }),
    runTransaction: mocks.runTransaction,
  },
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: () => 'MOCK_SERVER_TIMESTAMP' },
}));

import { GET, POST } from './route';
import { CASH_ACCOUNT_CODES } from '@/lib/finance/cashAccounts';

describe('POST /api/finance/cash-flows', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockOpeningDocs = [];
    mockIdemDocs = new Map();
    mockTxSet.mockReset();

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_1',
      userData: { company_code: 'COMP_A', role: 'staff', user_name: '홍길동' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.checkViewPermission.mockResolvedValue(true);

    mocks.runTransaction.mockImplementation(async (cb: (tx: {
      get: (ref: { id: string }) => Promise<{ exists: boolean; data: () => unknown }>;
      set: (ref: { id: string }, data: Record<string, unknown>) => void;
    }) => Promise<unknown>) => {
      const mockTx = {
        get: vi.fn(async (ref: { id: string }) => ({
          exists: mockIdemDocs.has(ref.id),
          data: () => mockIdemDocs.get(ref.id),
        })),
        set: vi.fn((ref: { id: string }, data: Record<string, unknown>) => {
          mockTxSet(ref, data);
          if (ref.id && data.idempotencyKey) mockIdemDocs.set(ref.id, data);
        }),
      };
      return cb(mockTx);
    });
  });

  const postReq = (body: unknown) =>
    new NextRequest('http://localhost/api/finance/cash-flows', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });

  it('권한 없음 403·쓰기 0', async () => {
    mocks.checkWritePermission.mockResolvedValue(false);
    const res = await POST(postReq({ type: 'IN', amount: 10000, idempotencyKey: 'idem_1' }));
    expect(res.status).toBe(403);
    expect(mockTxSet).toHaveBeenCalledTimes(0);
  });

  it('amount 0·-1·1.5·abc·10억 초과 → 400·쓰기 0', async () => {
    for (const amt of [0, -1, 1.5, 'abc', 1_000_000_001]) {
      mockTxSet.mockClear();
      const res = await POST(postReq({ type: 'IN', amount: amt, idempotencyKey: `k_${amt}` }));
      expect(res.status).toBe(400);
      expect(mockTxSet).toHaveBeenCalledTimes(0);
    }
  });

  it('같은 키 2회 → 쓰기 1회', async () => {
    const payload = { type: 'IN', amount: 50000, category: '매출 수금', memo: '메모', idempotencyKey: 'key_same' };
    const res1 = await POST(postReq(payload));
    expect(res1.status).toBe(200);
    const count1 = mockTxSet.mock.calls.length;
    expect(count1).toBeGreaterThan(0);

    const res2 = await POST(postReq(payload));
    expect(res2.status).toBe(200);
    expect(mockTxSet.mock.calls.length).toBe(count1);
  });

  it('정상 → set 인자 정확·date KST', async () => {
    const res = await POST(postReq({ type: 'OUT', amount: 25000, category: '소모품비', memo: '볼펜', idempotencyKey: 'key_norm' }));
    expect(res.status).toBe(200);
    expect(mockTxSet).toHaveBeenCalled();
    const [flowRef, flowData] = mockTxSet.mock.calls[0];
    expect(flowRef.id).toBe('mock_flow_id_123');
    expect(flowData.type).toBe('OUT');
    expect(flowData.amount).toBe(25000);
    expect(flowData.category).toBe('소모품비');
    expect(flowData.memo).toBe('볼펜');
    expect(flowData.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(flowData.created_by).toBe('홍길동');
    expect(flowData.created_by_uid).toBe('user_1');
    expect(flowData.created_at).toBe('MOCK_SERVER_TIMESTAMP');
  });
});

describe('GET /api/finance/cash-flows?summary=opening', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockOpeningDocs = [];
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_1',
      userData: { company_code: 'COMP_A', role: 'staff' },
    });
    mocks.checkViewPermission.mockResolvedValue(true);
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  const getReq = (summary = 'opening') =>
    new NextRequest(`http://localhost/api/finance/cash-flows?summary=${summary}`, { method: 'GET' });

  it('권한 없음 403', async () => {
    mocks.checkViewPermission.mockResolvedValue(false);
    mocks.checkWritePermission.mockResolvedValue(false);
    const res = await GET(getReq());
    expect(res.status).toBe(403);
  });

  it('OPENING 전표가 없으면 openingBalance: null', async () => {
    const res = await GET(getReq());
    expect(res.status).toBe(200);
    expect((await res.json()).openingBalance).toBeNull();
  });

  it('OPENING 전표 현금성 계정(101, 103) 차변-대변 합산 반영 및 reversed_by 제외', async () => {
    expect(CASH_ACCOUNT_CODES.has('101')).toBe(true);
    expect(CASH_ACCOUNT_CODES.has('103')).toBe(true);
    mockOpeningDocs = [
      {
        id: 'opening_1',
        data: () => ({
          source: 'OPENING',
          lines: [
            { account_code: '101', account_name: '현금', debit: 200000, credit: 0 },
            { account_code: '103', account_name: '보통예금', debit: 300000, credit: 50000 },
            { account_code: '108', account_name: '외상매출금', debit: 1000000, credit: 0 },
          ],
        }),
      },
      {
        id: 'opening_rev',
        data: () => ({ source: 'OPENING', reversed_by: 'rev_1', lines: [{ account_code: '101', debit: 999999, credit: 0 }] }),
      },
    ];

    const res = await GET(getReq());
    expect(res.status).toBe(200);
    // 101: 200,000 + 103: 250,000 = 450,000
    expect((await res.json()).openingBalance).toBe(450000);
  });
});
