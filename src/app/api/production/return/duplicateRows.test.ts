import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('POST /api/production/return duplicateRows (STKFIX1)', () => {
  let writtenUpdates: Array<{ ref: any; data: any }>;
  let writtenSets: Array<{ ref: any; data: any }>;

  beforeEach(() => {
    vi.clearAllMocks();
    writtenUpdates = [];
    writtenSets = [];
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-1', userData: { company_code: 'COMP-A' },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const setupReturnDb = (
    orderData: Record<string, unknown>,
    invItems: Array<{ id: string; item_name: string; quantity: number }>
  ) => {
    const createDoc = (id: string, dataObj?: Record<string, unknown>): any => ({
      id, path: `doc/${id}`,
      collection: () => ({ doc: (subId?: string) => createDoc(subId || 'new-auto-id') }),
      data: () => dataObj || {},
    });

    const runTransaction = vi.fn(async (cb) => {
      const transaction = {
        get: vi.fn().mockImplementation(async (ref: any) => {
          if (ref.id === 'ORD-01' || ref.path?.includes('ProductionOrders')) {
            return { exists: true, data: () => orderData };
          }
          return {
            docs: invItems.map(it => ({ id: it.id, ref: { id: it.id, path: `Items/${it.id}` }, data: () => it })),
          };
        }),
        set: vi.fn((ref, data) => { writtenSets.push({ ref, data }); }),
        update: vi.fn((ref, data) => { writtenUpdates.push({ ref, data }); }),
      };
      return await cb(transaction);
    });

    mocks.getAdminDb.mockReturnValue({
      collection: () => ({ doc: (id: string) => createDoc(id, orderData) }),
      runTransaction,
    });
  };

  const runPost = (items: Array<{ name: string; qty: number }>) =>
    POST(new NextRequest('http://localhost:3000/api/production/return', {
      method: 'POST', body: JSON.stringify({ orderId: 'ORD-01', items }),
    }));

  it('1. 같은 이름 2줄 합계가 소요량 초과 → 오류·쓰기 0', async () => {
    const orderData = { status: 'IN_PROGRESS', warehouse_id: 'WH-01', required_materials: [{ name: 'Bolt', required_qty: 5 }], returned_materials: [] };
    setupReturnDb(orderData, []);

    const res = await runPost([{ name: 'Bolt', qty: 3 }, { name: 'Bolt', qty: 3 }]);
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toContain('소요량(5)을 초과');
    expect(writtenSets.length).toBe(0);
    expect(writtenUpdates.length).toBe(0);
  });

  it('2. 같은 품목 2줄(2+3, 재고 5) → update 1회 10, IT 2건', async () => {
    const orderData = { status: 'IN_PROGRESS', warehouse_id: 'WH-01', warehouse_name: 'Main WH', required_materials: [{ name: 'Bolt', required_qty: 10 }], returned_materials: [] };
    const invItems = [{ id: 'bolt-doc', item_name: 'Bolt', quantity: 5 }];
    setupReturnDb(orderData, invItems);

    const res = await runPost([{ name: 'Bolt', qty: 2 }, { name: 'Bolt', qty: 3 }]);
    expect(res.status).toBe(200);

    const invUpdates = writtenUpdates.filter((u) => u.ref.path?.includes('Items/bolt-doc') || u.data.quantity === 10);
    expect(invUpdates.length).toBe(1);
    expect(invUpdates[0].data.quantity).toBe(10);

    const txSets = writtenSets.filter((s) => s.data.reason_code === 'RETURN');
    expect(txSets.length).toBe(2);
    expect(txSets[0].data.quantity).toBe(2);
    expect(txSets[0].data.item_id).toBe('bolt-doc');
    expect(txSets[1].data.quantity).toBe(3);
    expect(txSets[1].data.item_id).toBe('bolt-doc');
  });

  it('3. 없는 품목 같은 이름 2줄 → 신규 set 1회(quantity 합계), IT 2건 같은 item_id', async () => {
    const orderData = { status: 'IN_PROGRESS', warehouse_id: 'WH-01', warehouse_name: 'Main WH', required_materials: [{ name: 'SpecialNut', required_qty: 10 }], returned_materials: [] };
    setupReturnDb(orderData, []);

    const res = await runPost([{ name: 'SpecialNut', qty: 2 }, { name: 'SpecialNut', qty: 3 }]);
    expect(res.status).toBe(200);

    const newDocSets = writtenSets.filter((s) => s.data.item_name === 'SpecialNut' && s.data.warehouse_id === 'WH-01' && s.data.type !== 'IN');
    expect(newDocSets.length).toBe(1);
    expect(newDocSets[0].data.quantity).toBe(5);
    const generatedId = newDocSets[0].ref.id;

    const txSets = writtenSets.filter((s) => s.data.reason_code === 'RETURN');
    expect(txSets.length).toBe(2);
    expect(txSets[0].data.item_id).toBe(generatedId);
    expect(txSets[0].data.quantity).toBe(2);
    expect(txSets[1].data.item_id).toBe(generatedId);
    expect(txSets[1].data.quantity).toBe(3);
  });

  it('4. IT date 가 KST(가짜 시계 — vi.setSystemTime 으로 2026-10-08T16:30:00Z → 2026-10-09)', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-08T16:30:00Z'));

    const orderData = { status: 'IN_PROGRESS', warehouse_id: 'WH-01', warehouse_name: 'Main WH', required_materials: [{ name: 'Bolt', required_qty: 10 }], returned_materials: [] };
    const invItems = [{ id: 'bolt-doc', item_name: 'Bolt', quantity: 5 }];
    setupReturnDb(orderData, invItems);

    const res = await runPost([{ name: 'Bolt', qty: 2 }]);
    expect(res.status).toBe(200);

    const txSets = writtenSets.filter((s) => s.data.reason_code === 'RETURN');
    expect(txSets.length).toBe(1);
    expect(txSets[0].data.date).toBe('2026-10-09');
  });
});
