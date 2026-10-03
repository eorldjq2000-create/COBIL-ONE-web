import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => {
  const verifyUser = vi.fn();
  const checkWritePermission = vi.fn();
  const processSalesReturn = vi.fn();
  const collection = vi.fn();
  return { verifyUser, checkWritePermission, processSalesReturn, collection, db: { collection } };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.db }));
vi.mock('@/services/sales/salesReturn', () => ({
  processSalesReturn: mocks.processSalesReturn,
}));

import { POST } from './route';
import { createSalesReturnError } from '@/services/sales/returnAmounts';

describe('POST /api/sales/returns - Edge cases & Validations', () => {
  const postWithHeader = (body: any, key = 'VALID-KEY-12345678') =>
    POST(new NextRequest('http://localhost:3000/api/sales/returns', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
      body: JSON.stringify(body),
    }));

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-001',
      userData: { company_code: 'COMP-A', branch: 'HQ', role: 'admin' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  it('수량이 0이거나 음수이거나 소수점이면 400을 반환한다', async () => {
    for (const invalidQty of [0, -1, 1.5]) {
      const res = await postWithHeader({
        shipmentId: 'SH-1', reason_code: 'DAMAGED', restock: false,
        items: [{ item_id: 'IT-1', qty: invalidQty }],
      });
      expect(res.status).toBe(400);
    }
  });

  it('items 배열이 비어있거나 중복 품목이 있으면 400을 반환한다', async () => {
    const resEmpty = await postWithHeader({
      shipmentId: 'SH-1', reason_code: 'DAMAGED', restock: false, items: [],
    });
    expect(resEmpty.status).toBe(400);

    const resDup = await postWithHeader({
      shipmentId: 'SH-1', reason_code: 'DAMAGED', restock: false,
      items: [{ item_id: 'IT-1', qty: 1 }, { item_id: 'IT-1', qty: 2 }],
    });
    expect(resDup.status).toBe(400);
  });

  it('허용되지 않은 필드가 포함되어 있으면 400을 반환한다', async () => {
    const res = await postWithHeader({
      shipmentId: 'SH-1', reason_code: 'DAMAGED', restock: false,
      items: [{ item_id: 'IT-1', qty: 1 }],
      supply_amount: 10000,
    });
    expect(res.status).toBe(400);
  });

  it('사유가 OTHER인데 메모가 비어있으면 400을 반환한다', async () => {
    const res = await postWithHeader({
      shipmentId: 'SH-1', reason_code: 'OTHER', memo: '   ', restock: false,
      items: [{ item_id: 'IT-1', qty: 1 }],
    });
    expect(res.status).toBe(400);
  });

  it('동일 멱등키에 다른 해시(본문 다름)가 전달되면 409 IDEMPOTENCY_KEY_REUSED를 반환한다', async () => {
    mocks.processSalesReturn.mockRejectedValue(
      createSalesReturnError('IDEMPOTENCY_KEY_REUSED', 409, 'IDEMPOTENCY_KEY_REUSED')
    );

    const res = await postWithHeader({
      shipmentId: 'SH-1', reason_code: 'DAMAGED', restock: false,
      items: [{ item_id: 'IT-1', qty: 2 }],
    });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('권한 회수 후 멱등 재요청 시 403을 반환한다', async () => {
    mocks.processSalesReturn.mockRejectedValue(
      createSalesReturnError('타 지점 거래에 대한 권한이 없습니다.', 403, 'FORBIDDEN')
    );

    const res = await postWithHeader({
      shipmentId: 'SH-1', reason_code: 'DAMAGED', restock: false,
      items: [{ item_id: 'IT-1', qty: 1 }],
    });
    expect(res.status).toBe(403);
  });

  it('회계 월 마감 시 409 ACCOUNTING_MONTH_LOCKED를 반환한다', async () => {
    mocks.processSalesReturn.mockRejectedValue(
      createSalesReturnError('2026-10은 회계 마감된 달입니다', 409, 'ACCOUNTING_MONTH_LOCKED')
    );

    const res = await postWithHeader({
      shipmentId: 'SH-1', reason_code: 'DAMAGED', restock: false,
      items: [{ item_id: 'IT-1', qty: 1 }],
    });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error).toContain('회계 마감된 달입니다');
  });

  it('이미 전량 반품된 출하인 경우 409 ALREADY_FULLY_RETURNED를 반환한다', async () => {
    mocks.processSalesReturn.mockRejectedValue(
      createSalesReturnError('이미 전량 반품된 출하 건입니다.', 409, 'ALREADY_FULLY_RETURNED')
    );

    const res = await postWithHeader({
      shipmentId: 'SH-1', reason_code: 'DEFECT', restock: false,
      items: [{ item_id: 'IT-1', qty: 1 }],
    });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('ALREADY_FULLY_RETURNED');
  });
});
