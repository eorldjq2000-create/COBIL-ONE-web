import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

let hasWritten = false;
const writtenSets: any[] = [];
const writtenUpdates: any[] = [];

const mocks = vi.hoisted(() => {
  const transaction = { get: vi.fn(), set: vi.fn(), update: vi.fn(), delete: vi.fn() };
  const runTransaction = vi.fn(async (cb: (tx: any) => Promise<any>) => cb(transaction));
  const doc = vi.fn(), collection = vi.fn(), verifyUser = vi.fn(), checkWritePermission = vi.fn();
  return { transaction, runTransaction, doc, collection, verifyUser, checkWritePermission, db: { collection, runTransaction } };
});

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebaseAdmin', () => ({ db: mocks.db }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));

import { POST } from './route';

describe('POST /api/logistics/shipments/[id]/deliver', () => {
  const shipmentRef = { id: 'SH-1' };

  const createReq = () => {
    return new NextRequest('http://localhost:3000/api/logistics/shipments/SH-1/deliver', {
      method: 'POST',
    });
  };

  const defaultShipment = {
    status: 'SHIPPED',
    branch_id: 'HQ',
    sales_order_id: 'SO-1',
    status_history: [{ status: 'READY', at: '2026-10-01' }, { status: 'SHIPPED', at: '2026-10-02' }],
  };

  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    writtenSets.length = 0;
    writtenUpdates.length = 0;

    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-wh-1',
      userData: { company_code: 'COMP-A', branch: 'HQ', role: 'user', rank: '과장' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);

    mocks.transaction.set.mockImplementation((ref: any, data: any, opts: any) => {
      hasWritten = true;
      writtenSets.push({ ref, data, opts });
    });
    mocks.transaction.update.mockImplementation((ref: any, data: any) => {
      hasWritten = true;
      writtenUpdates.push({ ref, data });
    });

    mocks.collection.mockImplementation(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn((sub: string) => {
          if (sub === 'Shipments') return { doc: vi.fn(() => shipmentRef) };
          return { doc: vi.fn() };
        }),
      })),
    }));
  });

  const setupShipmentRead = (shipData: any, exists = true) => {
    mocks.transaction.get.mockImplementation(async (ref: any) => {
      if (hasWritten) throw new Error('Firestore read after write violation');
      if (ref === shipmentRef) {
        return { exists, data: () => shipData };
      }
      return { exists: false, data: () => null };
    });
  };

  it('SHIPPED 상태에서 배송 완료 처리 시 DELIVERED로 전이되고 status_history가 추가된다 (재고/원장/수주 쓰기 0)', async () => {
    setupShipmentRead(defaultShipment);
    const res = await POST(createReq(), { params: Promise.resolve({ id: 'SH-1' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.status).toBe('DELIVERED');

    // 오직 Shipments 1건만 merge write 수행
    expect(writtenSets.length).toBe(1);
    expect(writtenUpdates.length).toBe(0);
    expect(writtenSets[0].ref).toBe(shipmentRef);
    expect(writtenSets[0].data.status).toBe('DELIVERED');
    expect(writtenSets[0].data.status_history.length).toBe(3);
    expect(writtenSets[0].data.status_history[2].status).toBe('DELIVERED');
  });

  it('이미 DELIVERED 상태인 경우 idempotent 반환 및 쓰기 0회', async () => {
    setupShipmentRead({ ...defaultShipment, status: 'DELIVERED' });
    const res = await POST(createReq(), { params: Promise.resolve({ id: 'SH-1' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.idempotent).toBe(true);
    expect(body.status).toBe('DELIVERED');
    expect(writtenSets.length).toBe(0);
    expect(writtenUpdates.length).toBe(0);
  });

  it('READY 상태에서 호출 시 409 에러 및 쓰기 0회', async () => {
    setupShipmentRead({ ...defaultShipment, status: 'READY' });
    const res = await POST(createReq(), { params: Promise.resolve({ id: 'SH-1' }) });
    expect(res.status).toBe(409);
    expect(writtenSets.length).toBe(0);
    expect(writtenUpdates.length).toBe(0);
  });

  it('CANCELED 상태에서 호출 시 409 에러 및 쓰기 0회', async () => {
    setupShipmentRead({ ...defaultShipment, status: 'CANCELED' });
    const res = await POST(createReq(), { params: Promise.resolve({ id: 'SH-1' }) });
    expect(res.status).toBe(409);
    expect(writtenSets.length).toBe(0);
    expect(writtenUpdates.length).toBe(0);
  });

  it('전량 반품된 출하 건(return_status: FULL)은 409 에러 및 쓰기 0회', async () => {
    setupShipmentRead({ ...defaultShipment, return_status: 'FULL' });
    const res = await POST(createReq(), { params: Promise.resolve({ id: 'SH-1' }) });
    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.code).toBe('ALREADY_FULLY_RETURNED');
    expect(writtenSets.length).toBe(0);
  });

  it('타 지점 출하 건에 대해 권한 없는 사용자가 호출하면 403 에러 및 쓰기 0회', async () => {
    setupShipmentRead({ ...defaultShipment, branch_id: 'BRANCH-BUSAN' });
    const res = await POST(createReq(), { params: Promise.resolve({ id: 'SH-1' }) });
    expect(res.status).toBe(403);
    expect(writtenSets.length).toBe(0);
  });

  it('창고 관리 권한(canManageWarehouse)이 없으면 403 에러 및 쓰기 0회', async () => {
    mocks.checkWritePermission.mockResolvedValue(false);
    setupShipmentRead(defaultShipment);
    const res = await POST(createReq(), { params: Promise.resolve({ id: 'SH-1' }) });
    expect(res.status).toBe(403);
    expect(writtenSets.length).toBe(0);
  });
});
