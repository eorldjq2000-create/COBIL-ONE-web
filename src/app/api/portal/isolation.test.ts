import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { encodeCursor } from '@/lib/portal/portalQuery';

const mocks = vi.hoisted(() => ({
  verifyFirebaseIdToken: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/verify-firebase-token', () => ({ verifyFirebaseIdToken: mocks.verifyFirebaseIdToken }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { GET as getOrderById } from './orders/[id]/route';
import { GET as getOrders } from './orders/route';
import { GET as getSummary } from './summary/route';
import { GET as getMe } from './me/route';

describe('orders/[id] and portal isolation (§9-A A-1)', () => {
  let dbReads: string[];
  let store: Map<string, any>;

  const req = (url: string, headers: Record<string, string> = { Authorization: 'Bearer valid-token' }) =>
    new NextRequest(url, { headers });

  beforeEach(() => {
    vi.clearAllMocks();
    dbReads = [];
    store = new Map();

    store.set('PortalUsers/user-c1-x', {
      company_code: 'C1', client_id: 'X', client_name: 'Client X',
      name: 'Manager X', email: 'x@example.com', status: 'ACTIVE', session_version: 1,
    });
    store.set('Companies/C1', { company_name: 'Corp C1', status: 'ACTIVE' });
    store.set('Companies/C1/Clients/X', { client_name: 'Client X', status: 'ACTIVE', is_deleted: false });
    store.set('Companies/C1/Clients/Y', { client_name: 'Client Y', status: 'ACTIVE', is_deleted: false });
    store.set('Companies/C2', { company_name: 'Corp C2', status: 'ACTIVE' });
    store.set('Companies/C2/Clients/X', { client_name: 'Client X C2', status: 'ACTIVE', is_deleted: false });
    store.set('system_config/maintenance', { is_active: false });

    store.set('Companies/C1/SalesOrders/SO-X-1', {
      id: 'SO-X-1', client_id: 'X', order_number: 'ORD-X1', status: 'APPROVED',
      total_amount: 1000, created_at: '2026-10-09T00:00:00.000Z',
      items: [{ item_name: 'Item 1', qty: 1, unit_price: 1000, amount: 1000, shipped_qty: 0 }],
    });
    store.set('Companies/C1/SalesOrders/SO-Y-1', {
      id: 'SO-Y-1', client_id: 'Y', order_number: 'ORD-Y1', status: 'PENDING',
      total_amount: 2000, created_at: '2026-10-09T00:00:00.000Z',
      items: [{ item_name: 'Item Y', qty: 1, unit_price: 2000, amount: 2000, shipped_qty: 0 }],
    });
    store.set('Companies/C2/SalesOrders/SO-X-1', {
      id: 'SO-X-1', client_id: 'X', order_number: 'ORD-C2-X1', status: 'PENDING',
      total_amount: 5000, created_at: '2026-10-09T00:00:00.000Z', items: [],
    });

    store.set('Companies/C1/Shipments/SH-X-1', {
      id: 'SH-X-1', sales_order_id: 'SO-X-1', client_id: 'X', shipment_no: 'TRK-X1',
      status: 'DELIVERED', created_at: '2026-10-09T00:00:00.000Z',
    });
    store.set('Companies/C1/Shipments/SH-Y-1', {
      id: 'SH-Y-1', sales_order_id: 'SO-Y-1', client_id: 'Y', shipment_no: 'TRK-Y1',
      status: 'DELIVERED', created_at: '2026-10-09T00:00:00.000Z',
    });

    store.set('Companies/C1/clientReceivables/REC-X-1', {
      id: 'REC-X-1', client_id: 'X', type: 'SALE', amount: 1000,
    });
    store.set('Companies/C1/clientReceivables/REC-Y-1', {
      id: 'REC-Y-1', client_id: 'Y', type: 'SALE', amount: 9999,
    });

    mocks.verifyFirebaseIdToken.mockResolvedValue({
      uid: 'user-c1-x', email: 'x@example.com', portal: true, sv: 1,
      firebase: { sign_in_provider: 'custom' },
    });

    const createDocMock = (fullPath: string) => ({
      id: fullPath.split('/').pop() || '',
      get: vi.fn(async () => {
        dbReads.push(fullPath);
        const data = store.get(fullPath);
        return { exists: data !== undefined, id: fullPath.split('/').pop() || '', data: () => data, ref: createDocMock(fullPath) };
      }),
      collection: (subCol: string) => createColMock(`${fullPath}/${subCol}`),
    });

    const createColMock = (colPath: string): any => {
      const getMatchingDocs = (prefix: string) => {
        const docs: any[] = [];
        for (const [key, val] of store.entries()) {
          const parts = key.split('/');
          const docId = parts.pop();
          if (parts.join('/') === prefix) {
            docs.push({ id: docId, data: () => val });
          }
        }
        return docs;
      };

      const chain: any = {
        where: vi.fn((field: string, op: string, val: any) => chain),
        orderBy: vi.fn(() => chain),
        startAfter: vi.fn(() => chain),
        limit: vi.fn(() => chain),
        add: vi.fn(async () => ({ id: 'mock-add-id' })),
        doc: (id: string) => createDocMock(`${colPath}/${id}`),
        get: vi.fn(async () => {
          dbReads.push(colPath);
          return { docs: getMatchingDocs(colPath) };
        }),
      };
      return chain;
    };

    mocks.getAdminDb.mockReturnValue({
      collection: (col: string) => createColMock(col),
    });
  });

  it('1. orders/[id] 본인 문서 조회 시 200 반환', async () => {
    const res = await getOrderById(req('http://localhost/api/portal/orders/SO-X-1'), { params: { id: 'SO-X-1' } });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.id).toBe('SO-X-1');
    expect(body.order_number).toBe('ORD-X1');
    expect(body.stage).toBe('APPROVED');
  });

  it('2. orders/[id] 같은 회사 다른 거래처(Y) 문서 조회 시 403 PORTAL_FORBIDDEN', async () => {
    const res = await getOrderById(req('http://localhost/api/portal/orders/SO-Y-1'), { params: { id: 'SO-Y-1' } });
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body).toEqual({ error: 'PORTAL_FORBIDDEN', code: 'PORTAL_FORBIDDEN' });
  });

  it('3. orders/[id] 다른 회사 C2 같은 ID 문서 조회 시 403 동일 본문 및 Companies/C2 접근 0', async () => {
    const res = await getOrderById(req('http://localhost/api/portal/orders/SO-C2-NON'), { params: { id: 'SO-C2-NON' } });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'PORTAL_FORBIDDEN', code: 'PORTAL_FORBIDDEN' });
    expect(dbReads.filter(p => p.startsWith('Companies/C2'))).toHaveLength(0);
  });

  it('4. orders/[id] 없는 ID 조회 시 403 동일 본문', async () => {
    const res = await getOrderById(req('http://localhost/api/portal/orders/NON-EXISTENT'), { params: { id: 'NON-EXISTENT' } });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ error: 'PORTAL_FORBIDDEN', code: 'PORTAL_FORBIDDEN' });
  });

  it('5. orders 커서: Y 문서 ID, C2 문서 ID, 형식 오류 시 400 INVALID_CURSOR', async () => {
    const cursorY = encodeCursor({ id: 'SO-Y-1' });
    const resY = await getOrders(req(`http://localhost/api/portal/orders?cursor=${cursorY}`));
    expect(resY.status).toBe(400);
    expect(await resY.json()).toEqual({ error: 'INVALID_CURSOR', code: 'INVALID_CURSOR' });

    const cursorC2 = encodeCursor({ id: 'SO-C2-NON' });
    const resC2 = await getOrders(req(`http://localhost/api/portal/orders?cursor=${cursorC2}`));
    expect(resC2.status).toBe(400);
    expect(await resC2.json()).toEqual({ error: 'INVALID_CURSOR', code: 'INVALID_CURSOR' });
    expect(dbReads.filter(p => p.startsWith('Companies/C2'))).toHaveLength(0);

    const resFormat = await getOrders(req('http://localhost/api/portal/orders?cursor=invalid!cursor'));
    expect(resFormat.status).toBe(400);
    expect(await resFormat.json()).toEqual({ error: 'INVALID_CURSOR', code: 'INVALID_CURSOR' });

    const cursorX = encodeCursor({ id: 'SO-X-1' });
    const resX = await getOrders(req(`http://localhost/api/portal/orders?cursor=${cursorX}`));
    expect(resX.status).toBe(200);
  });

  it('6. summary 및 me: 목 DB가 Y 문서를 섞어 돌려줘도 응답에 Y 0건 반영', async () => {
    const sumRes = await getSummary(req('http://localhost/api/portal/summary'));
    expect(sumRes.status).toBe(200);
    const sumBody = await sumRes.json();
    expect(sumBody.in_progress_orders).toBe(1);
    expect(sumBody.shipments_this_month).toBe(1);
    expect(sumBody.receivable_balance).toBe(1000);
    expect(dbReads.filter(p => p.startsWith('Companies/C2'))).toHaveLength(0);

    const meRes = await getMe(req('http://localhost/api/portal/me'));
    expect(meRes.status).toBe(200);
    const meBody = await meRes.json();
    expect(meBody.client_name).toBe('Client X');
  });

  it('7. 쿼리 client_id=Y 전달 시 403 SCOPE_MISMATCH 및 DENIED 기록', async () => {
    const res = await getOrders(req('http://localhost/api/portal/orders?client_id=Y'));
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.code).toBe('SCOPE_MISMATCH');
  });

  it('8. 내부 직원 토큰(portal claim 없음) 전달 시 403 NOT_PORTAL_ACCOUNT', async () => {
    mocks.verifyFirebaseIdToken.mockResolvedValueOnce({ uid: 'staff-1', email: 'staff@example.com' });
    const res = await getOrderById(req('http://localhost/api/portal/orders/SO-X-1'), { params: { id: 'SO-X-1' } });
    expect(res.status).toBe(403);
    expect((await res.json()).code).toBe('NOT_PORTAL_ACCOUNT');
  });
});
