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

import { GET, POST } from './route';

describe('POST & GET /api/sales/returns - Basic flows', () => {
  const reqPost = (body: any, headers: Record<string, string> = {}) =>
    POST(new NextRequest('http://localhost:3000/api/sales/returns', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    }));

  const reqGet = (query = '') =>
    GET(new NextRequest(`http://localhost:3000/api/sales/returns${query}`));

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-001',
      userData: { company_code: 'COMP-A', branch: 'HQ', role: 'admin', user_name: '영업담당' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  it('Idempotency-Key 헤더가 없거나 형식이 틀리면 400을 반환한다', async () => {
    const resNoKey = await reqPost({ shipmentId: 'SH-1', reason_code: 'DAMAGED', restock: false, items: [{ item_id: 'IT-1', qty: 1 }] });
    expect(resNoKey.status).toBe(400);

    const resInvalidKey = await reqPost(
      { shipmentId: 'SH-1', reason_code: 'DAMAGED', restock: false, items: [{ item_id: 'IT-1', qty: 1 }] },
      { 'Idempotency-Key': 'short' }
    );
    expect(resInvalidKey.status).toBe(400);
  });

  it('canWriteSales 권한이 없으면 403을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-002',
      userData: { company_code: 'COMP-A', branch: 'HQ', role: 'user', user_name: '권한없음' },
    });
    mocks.checkWritePermission.mockResolvedValue(false);

    const res = await reqPost(
      { shipmentId: 'SH-1', reason_code: 'DAMAGED', restock: false, items: [{ item_id: 'IT-1', qty: 1 }] },
      { 'Idempotency-Key': 'KEY-VALID-12345678' }
    );
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('canWriteSales');
  });

  it('restock: true이고 canManageWarehouse 권한이 없으면 403을 반환한다', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-003',
      userData: { company_code: 'COMP-A', branch: 'HQ', role: 'user', user_name: '창고권한없음' },
    });
    mocks.checkWritePermission.mockImplementation(async (_uid, _cc, perm) => perm === 'canWriteSales');

    const res = await reqPost(
      { shipmentId: 'SH-1', reason_code: 'DAMAGED', restock: true, items: [{ item_id: 'IT-1', qty: 1 }] },
      { 'Idempotency-Key': 'KEY-VALID-12345678' }
    );
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain('canManageWarehouse');
  });

  it('정상적인 반품 요청은 201을 반환한다', async () => {
    mocks.processSalesReturn.mockResolvedValue({
      idempotent: false, returnId: 'SR_KEY-1', returnNo: 'SR-20261003-0001',
      supply_amount: 10000, vat: 1000, total_amount: 11000, restocked: false,
      journalCreated: true, salesOrderStatus: 'PARTIALLY_SHIPPED', remainingQtyByItem: { 'IT-1': 5 },
    });

    const res = await reqPost(
      { shipmentId: 'SH-1', reason_code: 'DEFECT', restock: false, items: [{ item_id: 'IT-1', qty: 1 }] },
      { 'Idempotency-Key': 'KEY-VALID-12345678' }
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.returnNo).toBe('SR-20261003-0001');
    expect(body.total_amount).toBe(11000);
  });

  it('동일 멱등키 재요청 시 200 idempotent를 반환한다', async () => {
    mocks.processSalesReturn.mockResolvedValue({
      idempotent: true, returnId: 'SR_KEY-1', returnNo: 'SR-20261003-0001',
      supply_amount: 10000, vat: 1000, total_amount: 11000, restocked: false,
      journalCreated: true, salesOrderStatus: 'PARTIALLY_SHIPPED', remainingQtyByItem: { 'IT-1': 5 },
    });

    const res = await reqPost(
      { shipmentId: 'SH-1', reason_code: 'DEFECT', restock: false, items: [{ item_id: 'IT-1', qty: 1 }] },
      { 'Idempotency-Key': 'KEY-VALID-12345678' }
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.idempotent).toBe(true);
  });

  it('GET ?shipmentId= 반품 이력 정상 조회 및 날짜 ISO 직렬화', async () => {
    const mockDate = new Date('2026-10-03T05:00:00.000Z');
    mocks.collection.mockImplementation(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn(() => ({
          where: vi.fn(() => ({
            get: vi.fn(async () => ({
              docs: [{
                id: 'SR_1',
                data: () => ({
                  return_id: 'SR_1', return_no: 'SR-001', branch_id: 'HQ',
                  created_at: { toDate: () => mockDate }, reason_code: 'DAMAGED',
                  restock: true, items: [{ item_id: 'IT-1', qty: 2 }],
                  supply_amount: 20000, vat: 2000, total_amount: 22000,
                }),
              }],
            })),
          })),
        })),
      })),
    }));

    const res = await reqGet('?shipmentId=SH-1');
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.items).toHaveLength(1);
    expect(body.items[0].returnNo).toBe('SR-001');
    expect(body.items[0].created_at).toBe(mockDate.toISOString());
  });
});
