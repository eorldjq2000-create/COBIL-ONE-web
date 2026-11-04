import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  runTransaction: vi.fn(),
  logWORMEvent: vi.fn(),
  assertMonthOpen: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/audit/wormLogger', () => ({ logWORMEvent: mocks.logWORMEvent }));
vi.mock('@/lib/finance/monthLock', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/finance/monthLock')>();
  return { ...actual, assertMonthOpen: mocks.assertMonthOpen };
});

let mockExistingOpeningDocs: any[] = [];
let mockTxSets: any[] = [];

vi.mock('@/lib/firebaseAdmin', () => ({
  adminDb: {
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          doc: vi.fn(() => ({ id: 'entry-mock-id' })),
          where: vi.fn(() => ({ get: vi.fn(async () => ({ forEach: (cb: any) => mockExistingOpeningDocs.forEach(cb) })) })),
        })),
      })),
    })),
    runTransaction: mocks.runTransaction,
  },
}));

import { POST } from './route';

describe('POST /api/finance/opening-balance — Balancing Ack & WORM in TX', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockExistingOpeningDocs = [];
    mockTxSets = [];
    mocks.assertMonthOpen.mockResolvedValue(undefined);
    mocks.logWORMEvent.mockResolvedValue({ logId: 'worm-1' });
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'admin-1', userData: { company_code: 'COMP-A', role: 'admin' } });

    mocks.runTransaction.mockImplementation(async (cb: (tx: any) => Promise<any>) => {
      const mockTx = {
        get: vi.fn(async () => ({ forEach: (fn: any) => mockExistingOpeningDocs.forEach(fn) })),
        set: vi.fn((ref: any, data: any) => { mockTxSets.push({ ref, data }); }),
      };
      return await cb(mockTx);
    });
  });

  const sendPost = (body: Record<string, unknown>) =>
    POST(new NextRequest('http://localhost/api/finance/opening-balance', { method: 'POST', body: JSON.stringify(body) }));

  it('차대 균형 (차액 0원) -> 플래그 없이 200 + balancing_amount 0', async () => {
    const res = await sendPost({
      base_date: '2025-12-31',
      lines: [{ account_code: '101', debit: 500000, credit: 0 }, { account_code: '251', debit: 0, credit: 500000 }],
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.balancing_amount).toBe(0);
    expect(body.balancing_side).toBeNull();
    expect(mockTxSets).toHaveLength(1);
    expect(mocks.logWORMEvent).toHaveBeenCalledTimes(1);
  });

  it('차 > 대 불일치 시 플래그 없음 -> 400 BALANCING_ACK_REQUIRED (side: credit)', async () => {
    const res = await sendPost({
      base_date: '2025-12-31',
      lines: [{ account_code: '101', debit: 500000, credit: 0 }, { account_code: '251', debit: 0, credit: 300000 }],
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('BALANCING_ACK_REQUIRED');
    expect(body.balancing_amount).toBe(200000);
    expect(body.balancing_side).toBe('credit');
    expect(body.error).toContain('화면을 새로고침한 뒤 다시 시도하세요');
    expect(mockTxSets).toHaveLength(0);
  });

  it('대 > 차 불일치 시 플래그 없음 -> 400 BALANCING_ACK_REQUIRED (side: debit)', async () => {
    const res = await sendPost({
      base_date: '2025-12-31',
      lines: [{ account_code: '101', debit: 100000, credit: 0 }, { account_code: '251', debit: 0, credit: 400000 }],
    });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.code).toBe('BALANCING_ACK_REQUIRED');
    expect(body.balancing_amount).toBe(300000);
    expect(body.balancing_side).toBe('debit');
    expect(mockTxSets).toHaveLength(0);
  });

  it('플래그 true이나 예상 금액 불일치 -> 400 BALANCING_ACK_REQUIRED', async () => {
    const res = await sendPost({
      base_date: '2025-12-31',
      lines: [{ account_code: '101', debit: 500000, credit: 0 }, { account_code: '251', debit: 0, credit: 300000 }],
      acknowledgeBalancingTo375: true, expectedBalancingAmount: 999999, expectedBalancingSide: 'credit',
    });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('BALANCING_ACK_REQUIRED');
    expect(mockTxSets).toHaveLength(0);
  });

  it('예상 방향 불일치 -> 400 BALANCING_ACK_REQUIRED', async () => {
    const res = await sendPost({
      base_date: '2025-12-31',
      lines: [{ account_code: '101', debit: 500000, credit: 0 }, { account_code: '251', debit: 0, credit: 300000 }],
      acknowledgeBalancingTo375: true, expectedBalancingAmount: 200000, expectedBalancingSide: 'debit',
    });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('BALANCING_ACK_REQUIRED');
    expect(mockTxSets).toHaveLength(0);
  });

  it('정상 확인 시 200 + 375 줄 자동 추가', async () => {
    const res = await sendPost({
      base_date: '2025-12-31',
      lines: [{ account_code: '101', debit: 500000, credit: 0 }, { account_code: '251', debit: 0, credit: 300000 }],
      acknowledgeBalancingTo375: true, expectedBalancingAmount: 200000, expectedBalancingSide: 'credit',
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.balancing_amount).toBe(200000);
    expect(body.balancing_side).toBe('credit');
    const savedDoc = mockTxSets[0].data;
    const line375 = savedDoc.lines.find((l: any) => l.account_code === '375');
    expect(line375).toBeDefined();
    expect(line375.credit).toBe(200000);
  });

  it('중복 계정·기존 375 행(차변100·대변40)·0원 행 혼합 시 정상 처리', async () => {
    const res = await sendPost({
      base_date: '2025-12-31',
      lines: [
        { account_code: '101', debit: 200, credit: 0 },
        { account_code: '101', debit: 300, credit: 0 },
        { account_code: '375', debit: 100, credit: 0 },
        { account_code: '375', debit: 0, credit: 40 },
        { account_code: '251', debit: 0, credit: 200 },
        { account_code: '108', debit: 0, credit: 0 },
      ],
      acknowledgeBalancingTo375: true, expectedBalancingAmount: 360, expectedBalancingSide: 'credit',
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.balancing_amount).toBe(360);
    expect(body.balancing_side).toBe('credit');
    const savedDoc = mockTxSets[0].data;
    const line375 = savedDoc.lines.find((l: any) => l.account_code === '375');
    expect(line375).toBeDefined();
    expect(line375.credit).toBe(300);
  });

  it('이미 활성 OPENING 전표가 있으면 409 OPENING_EXISTS', async () => {
    mockExistingOpeningDocs = [{ id: 'prev-1', data: () => ({ status: 'POSTED', reversed_by: null }) }];
    const res = await sendPost({
      base_date: '2025-12-31',
      lines: [{ account_code: '101', debit: 500000, credit: 0 }, { account_code: '251', debit: 0, credit: 500000 }],
    });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('OPENING_EXISTS');
    expect(mockTxSets).toHaveLength(0);
  });

  it('감사 기록 실패 시 트랜잭션 실패로 전표 미생성 (500)', async () => {
    mocks.logWORMEvent.mockRejectedValue(new Error('WORM DB unavailable'));
    const res = await sendPost({
      base_date: '2025-12-31',
      lines: [{ account_code: '101', debit: 500000, credit: 0 }, { account_code: '251', debit: 0, credit: 500000 }],
    });
    expect(res.status).toBe(500);
  });
});
