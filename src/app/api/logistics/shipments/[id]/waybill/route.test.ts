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

import { POST, DELETE } from './route';

describe('WY2 /api/logistics/shipments/[id]/waybill routes', () => {
  const shipmentRef = { id: 'SH-1' };
  const queryRef = { _isQuery: true };
  const defaultShipment = { status: 'READY', branch_id: 'HQ', waybills: [] as any[] };

  const postReq = (body?: any) =>
    new NextRequest('http://localhost:3000/api/logistics/shipments/SH-1/waybill', {
      method: 'POST',
      body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
    });
  const delReq = (q?: string) =>
    new NextRequest(`http://localhost:3000/api/logistics/shipments/SH-1/waybill${q !== undefined ? `?${q}` : ''}`, {
      method: 'DELETE',
    });

  const setupShipment = (data: any, exists = true, dupDocs: any[] = []) => {
    mocks.transaction.get.mockImplementation(async (target: any) => {
      if (hasWritten) throw new Error('Firestore read after write violation');
      if (target === shipmentRef) return { exists, data: () => data, id: 'SH-1' };
      if (target === queryRef) return { docs: dupDocs.map(d => ({ id: d.id, data: () => d })), empty: dupDocs.length === 0 };
      return { exists: false, data: () => null };
    });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    writtenSets.length = 0;
    writtenUpdates.length = 0;
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u-1', userData: { company_code: 'COMP-A', branch: 'HQ', role: 'user', rank: '과장' } });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.transaction.set.mockImplementation((ref: any, data: any, opts: any) => { hasWritten = true; writtenSets.push({ ref, data, opts }); });
    mocks.transaction.update.mockImplementation((ref: any, data: any) => { hasWritten = true; writtenUpdates.push({ ref, data }); });
    mocks.collection.mockImplementation(() => ({
      doc: vi.fn(() => ({ collection: vi.fn((sub: string) => (sub === 'Shipments' ? { doc: vi.fn(() => shipmentRef), where: vi.fn(() => queryRef) } : { doc: vi.fn() })) })),
    }));
  });

  it('본문 없음/JSON 아님 시 400 및 쓰기 0회', async () => {
    const res1 = await POST(postReq(), { params: Promise.resolve({ id: 'SH-1' }) });
    const res2 = await POST(postReq('{invalid json'), { params: Promise.resolve({ id: 'SH-1' }) });
    expect(res1.status).toBe(400);
    expect(res2.status).toBe(400);
    expect(writtenSets.length).toBe(0);
    expect(writtenUpdates.length).toBe(0);
  });

  it('번호 7자·공백·한글 등 비정형 400 및 쓰기 0회', async () => {
    for (const number of ['1234567', '   ', '운송장번호한글입력', '1234@5678']) {
      const res = await POST(postReq({ carrier: 'CJ', number, boxes: 1 }), { params: Promise.resolve({ id: 'SH-1' }) });
      expect(res.status).toBe(400);
    }
    expect(writtenSets.length).toBe(0);
  });

  it('공백·하이픈 포함 유효 번호 정규화 성공 및 알 수 없는 carrier는 ETC 처리', async () => {
    setupShipment(defaultShipment);
    const res = await POST(postReq({ carrier: '미등록택배', number: ' 1234-5678-90 ', boxes: 1 }), { params: Promise.resolve({ id: 'SH-1' }) });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.tracking_number).toBe('1234567890');
    expect(body.carrier_code).toBe('ETC');
    expect(writtenSets.length).toBe(1);
    expect(writtenSets[0].data.carrier_name).toBe('기타');
  });

  it('boxes 0 또는 문자열 시 400 및 쓰기 0회', async () => {
    const res1 = await POST(postReq({ carrier: 'CJ', number: '1234567890', boxes: 0 }), { params: Promise.resolve({ id: 'SH-1' }) });
    const res2 = await POST(postReq({ carrier: 'CJ', number: '1234567890', boxes: '두박스' }), { params: Promise.resolve({ id: 'SH-1' }) });
    expect(res1.status).toBe(400);
    expect(res2.status).toBe(400);
    expect(writtenSets.length).toBe(0);
  });

  it('존재하지 않는 id 시 404 NOT_FOUND 및 쓰기 0회', async () => {
    setupShipment(null, false);
    const res = await POST(postReq({ carrier: 'CJ', number: '1234567890' }), { params: Promise.resolve({ id: 'NO-ID' }) });
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe('NOT_FOUND');
    expect(writtenSets.length).toBe(0);
  });

  it('READY, SHIPPED, PARTIAL_SHIPPED 상태 성공 및 invoice_no 보존', async () => {
    for (const status of ['READY', 'SHIPPED', 'PARTIAL_SHIPPED']) {
      hasWritten = false;
      writtenSets.length = 0;
      setupShipment({ status, branch_id: 'HQ', invoice_no: 'INV-PRESERVE-1', waybills: [] });
      const res = await POST(postReq({ carrier: 'CJ', number: '1234567890' }), { params: Promise.resolve({ id: 'SH-1' }) });
      expect(res.status).toBe(200);
      expect(writtenSets.length).toBe(1);
      expect(writtenSets[0].data.status).toBeUndefined();
      expect(writtenSets[0].data.invoice_no).toBeUndefined();
    }
  });

  it('CANCELED, DELIVERED 상태 409 및 쓰기 0회', async () => {
    for (const status of ['CANCELED', 'DELIVERED']) {
      setupShipment({ ...defaultShipment, status });
      const res = await POST(postReq({ carrier: 'CJ', number: '1234567890' }), { params: Promise.resolve({ id: 'SH-1' }) });
      expect(res.status).toBe(409);
      expect((await res.json()).code).toBe('INVALID_STATUS');
    }
    expect(writtenSets.length).toBe(0);
  });

  it('다른 출하서와 번호 중복 시 409 DUPLICATE_TRACKING 및 쓰기 0회', async () => {
    setupShipment(defaultShipment, true, [{ id: 'SH-ANOTHER' }]);
    const res = await POST(postReq({ carrier: 'CJ', number: '1234567890' }), { params: Promise.resolve({ id: 'SH-1' }) });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('DUPLICATE_TRACKING');
    expect(writtenSets.length).toBe(0);
  });

  it('같은 문서 같은 번호 재전송 시 200 idempotent 및 쓰기 0회', async () => {
    setupShipment({ ...defaultShipment, waybills: [{ carrier_code: 'CJ', tracking_number: '1234567890', boxes: 1 }] });
    const res = await POST(postReq({ carrier: 'CJ', number: '1234567890' }), { params: Promise.resolve({ id: 'SH-1' }) });
    expect(res.status).toBe(200);
    expect((await res.json()).idempotent).toBe(true);
    expect(writtenSets.length).toBe(0);
  });

  it('21번째 운송장 부착 시 400 에러 및 쓰기 0회', async () => {
    const waybills = Array.from({ length: 20 }, (_, i) => ({ carrier_code: 'CJ', tracking_number: `100000000${i}`, boxes: 1 }));
    setupShipment({ ...defaultShipment, waybills });
    const res = await POST(postReq({ carrier: 'CJ', number: '9999999999' }), { params: Promise.resolve({ id: 'SH-1' }) });
    expect(res.status).toBe(400);
    expect(writtenSets.length).toBe(0);
  });

  it('타 지점 문서 접근 및 권한 없음 시 403 및 쓰기 0회', async () => {
    setupShipment({ ...defaultShipment, branch_id: 'BRANCH-BUSAN' });
    const resBranch = await POST(postReq({ carrier: 'CJ', number: '1234567890' }), { params: Promise.resolve({ id: 'SH-1' }) });
    expect(resBranch.status).toBe(403);
    mocks.checkWritePermission.mockResolvedValue(false);
    setupShipment(defaultShipment);
    const resPerm = await POST(postReq({ carrier: 'CJ', number: '1234567890' }), { params: Promise.resolve({ id: 'SH-1' }) });
    expect(resPerm.status).toBe(403);
    expect(writtenSets.length).toBe(0);
  });

  it('DELETE: 없는 번호 404 및 쓰기 0회, 마지막 번호 삭제 시 NONE 전이', async () => {
    setupShipment({ ...defaultShipment, waybills: [{ carrier_code: 'CJ', tracking_number: '1234567890', boxes: 1 }] });
    const resMissing = await DELETE(delReq('tracking_number=9999999999'), { params: Promise.resolve({ id: 'SH-1' }) });
    expect(resMissing.status).toBe(404);
    expect(writtenSets.length).toBe(0);

    const resDel = await DELETE(delReq('tracking_number=1234567890'), { params: Promise.resolve({ id: 'SH-1' }) });
    expect(resDel.status).toBe(200);
    const body = await resDel.json();
    expect(body.tracking_status).toBe('NONE');
    expect(writtenSets.length).toBe(1);
    expect(writtenSets[0].data.tracking_status).toBe('NONE');
    expect(writtenSets[0].data.tracking_number).toBe('');
  });
});
