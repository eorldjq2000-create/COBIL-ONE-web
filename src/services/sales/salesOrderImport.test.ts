import { describe, it, expect, vi, beforeEach } from 'vitest';
import { z } from 'zod';

const mockCreateOrder = vi.fn();
vi.mock('@/services/sales.service', () => ({
  SalesService: { createOrder: (...args: any[]) => mockCreateOrder(...args) },
}));

import { previewSalesOrderImport, commitSalesOrderImport, uuidFromKey } from './salesOrderImport';

function createMockDb(clientsData: Array<{ id: string; name: string; is_deleted?: boolean; status?: string }>) {
  const writeSpies = { set: vi.fn(), update: vi.fn(), delete: vi.fn(), runTransaction: vi.fn() };
  const db = {
    ...writeSpies,
    collection: (colName: string) => ({
      doc: () => ({
        collection: () => ({
          where: (_f: string, _op: string, val: string) => ({
            get: async () => ({
              docs: clientsData.filter((c) => c.name === val).map((doc) => ({ id: doc.id, data: () => doc })),
            }),
          }),
        }),
      }),
    }),
  };
  return { db, writeSpies };
}

describe('salesOrderImport service', () => {
  beforeEach(() => { vi.clearAllMocks(); });

  it('uuidFromKey 가 zod uuid 를 완벽히 통과한다', () => {
    const uuidSchema = z.string().uuid();
    const r1 = uuidFromKey('idemp:ORD-1'), r2 = uuidFromKey('idemp:ORD-2');
    expect(uuidSchema.safeParse(r1).success).toBe(true);
    expect(uuidSchema.safeParse(r2).success).toBe(true);
    expect(uuidFromKey('idemp:ORD-1')).toBe(r1);
    expect(r1).not.toBe(r2);
  });

  it('preview: 쓰기 0회, createOrder 0회 단언', async () => {
    const { db, writeSpies } = createMockDb([{ id: 'C1', name: 'A' }, { id: 'C2', name: 'B' }]);
    const raw = [
      { 주문키: 'ORD-1', 거래처명: 'A', 납기일: '2026-10-20', 품목명: 'P1', 수량: 10, 단가: 1000 },
      { 주문키: 'ORD-2', 거래처명: 'B', 납기일: '2026-10-22', 품목명: 'P2', 수량: 5, 단가: 2000 },
    ];
    const res = await previewSalesOrderImport(db, 'CC1', raw);
    expect(res.okCount).toBe(2);
    expect(res.errorCount).toBe(0);
    expect(res.orders[0].total).toBe(10000);
    expect(writeSpies.set).not.toHaveBeenCalled();
    expect(writeSpies.update).not.toHaveBeenCalled();
    expect(writeSpies.delete).not.toHaveBeenCalled();
    expect(writeSpies.runTransaction).not.toHaveBeenCalled();
    expect(mockCreateOrder).not.toHaveBeenCalled();
  });

  it('거래처 0건(CLIENT_NOT_FOUND), 2건(CLIENT_AMBIGUOUS), 삭제 및 INACTIVE 처리', async () => {
    const { db } = createMockDb([
      { id: 'C1', name: '중복' }, { id: 'C2', name: '중복' },
      { id: 'C3', name: '삭제', is_deleted: true }, { id: 'C4', name: '비활성', status: 'INACTIVE' },
    ]);
    const raw = [
      { 주문키: 'O1', 거래처명: '미존재', 납기일: '2026-10-20', 품목명: 'P', 수량: 1, 단가: 100 },
      { 주문키: 'O2', 거래처명: '중복', 납기일: '2026-10-20', 품목명: 'P', 수량: 1, 단가: 100 },
      { 주문키: 'O3', 거래처명: '삭제', 납기일: '2026-10-20', 품목명: 'P', 수량: 1, 단가: 100 },
      { 주문키: 'O4', 거래처명: '비활성', 납기일: '2026-10-20', 품목명: 'P', 수량: 1, 단가: 100 },
    ];
    const res = await previewSalesOrderImport(db, 'CC1', raw);
    expect(res.okCount).toBe(0);
    expect(res.errorCount).toBe(4);
    const codes = res.errors.map((e) => e.code);
    expect(codes).toContain('CLIENT_NOT_FOUND');
    expect(codes).toContain('CLIENT_AMBIGUOUS');
  });

  it('commit: 오류가 1건이라도 있으면 createOrder 0회 (부분 등록 금지)', async () => {
    const { db } = createMockDb([{ id: 'C1', name: 'A' }]);
    const raw = [
      { 주문키: 'O1', 거래처명: 'A', 납기일: '2026-10-20', 품목명: 'P', 수량: 1, 단가: 1000 },
      { 주문키: 'O2', 거래처명: 'B', 납기일: '2026-10-20', 품목명: 'P', 수량: 1, 단가: 2000 },
    ];
    const res = await commitSalesOrderImport(db, 'CC1', 'uid-1', { branch: '지점' }, raw, 'k1');
    expect(res.committed).toBe(0);
    expect(res.errors && res.errors.length).toBeGreaterThan(0);
    expect(mockCreateOrder).not.toHaveBeenCalled();
  });

  it('commit: 정상 3주문 → createOrder 3회, payload 형태 및 재전송 멱등키 일치', async () => {
    const { db } = createMockDb([{ id: 'C1', name: 'A' }, { id: 'C2', name: 'B' }, { id: 'C3', name: 'C' }]);
    mockCreateOrder.mockResolvedValueOnce('ID-1').mockResolvedValueOnce('ID-2').mockResolvedValueOnce('ID-3');

    const raw = [
      { 주문키: 'O1', 거래처명: 'A', 납기일: '2026-10-20', 품목명: 'P1', 규격: 'S1', 수량: 10, 단가: 1000, 메모: 'M1' },
      { 주문키: 'O2', 거래처명: 'B', 납기일: '2026-10-21', 품목명: 'P2', 수량: 20, 단가: 500 },
      { 주문키: 'O3', 거래처명: 'C', 납기일: '2026-10-22', 품목명: 'P3', 수량: 30, 단가: 200 },
    ];
    const idempKey = 'batch-idemp-999';
    const res = await commitSalesOrderImport(db, 'CC1', 'uid-1', { branch: '지점1' }, raw, idempKey);

    expect(res.committed).toBe(3);
    expect(res.orderIds).toEqual(['ID-1', 'ID-2', 'ID-3']);
    expect(mockCreateOrder).toHaveBeenCalledTimes(3);

    const call0 = mockCreateOrder.mock.calls[0];
    expect(call0[0]).toBe('CC1');
    expect(call0[1].client_id).toBe('C1');
    expect(call0[1].branch_id).toBe('지점1');
    expect(call0[1].memo).toBe('M1');
    expect(call0[1].idempotency_key).toBe(uuidFromKey(`${idempKey}:O1`));
  });

  it('commit: 2번째 주문 CREDIT_LIMIT_EXCEEDED 발생 시 1, 3번 등록 및 failed 1건 반환', async () => {
    const { db } = createMockDb([{ id: 'C1', name: 'A' }, { id: 'C2', name: 'B' }, { id: 'C3', name: 'C' }]);
    const creditErr: any = new Error('Credit limit exceeded');
    creditErr.code = 'CREDIT_LIMIT_EXCEEDED';
    mockCreateOrder.mockResolvedValueOnce('ID-1').mockRejectedValueOnce(creditErr).mockResolvedValueOnce('ID-3');

    const raw = [
      { 주문키: 'O1', 거래처명: 'A', 납기일: '2026-10-20', 품목명: 'P', 수량: 1, 단가: 100 },
      { 주문키: 'O2', 거래처명: 'B', 납기일: '2026-10-21', 품목명: 'P', 수량: 1, 단가: 100 },
      { 주문키: 'O3', 거래처명: 'C', 납기일: '2026-10-22', 품목명: 'P', 수량: 1, 단가: 100 },
    ];
    const res = await commitSalesOrderImport(db, 'CC1', 'uid-1', { branch: '본사' }, raw, 'idemp-xyz');
    expect(res.committed).toBe(2);
    expect(res.orderIds).toEqual(['ID-1', 'ID-3']);
    expect(res.failed).toEqual([{ key: 'O2', code: 'CREDIT_LIMIT_EXCEEDED' }]);
    expect(mockCreateOrder).toHaveBeenCalledTimes(3);
  });
});
