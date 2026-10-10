import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  checkParcelRequestLimit: vi.fn(),
  fetchWithTimeout: vi.fn(),
  shipmentGet: vi.fn(),
  shipmentUpdate: vi.fn(),
  globalApisGet: vi.fn(),
  runTransaction: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/logistics/parcelRateLimit', () => ({
  checkParcelRequestLimit: mocks.checkParcelRequestLimit,
  checkParcelLimit: vi.fn().mockResolvedValue({ ok: true }),
}));
vi.mock('@/lib/fetchWithTimeout', () => ({ fetchWithTimeout: mocks.fetchWithTimeout }));

const defaultDoc = { get: vi.fn(async () => ({ exists: false, data: () => ({}) })), set: vi.fn(), update: vi.fn() };
const txMock = {
  get: vi.fn(async (ref: any) => (ref?.get ? ref.get() : { exists: false, data: () => ({}) })),
  update: vi.fn((ref: any, data: any) => (ref?.update ? ref.update(data) : Promise.resolve())),
  set: vi.fn((ref: any, data: any, opts?: any) => (ref?.set ? ref.set(data, opts) : Promise.resolve())),
};
const shipmentDoc = { get: mocks.shipmentGet, update: mocks.shipmentUpdate };

vi.mock('@/lib/firebaseAdmin', () => ({
  db: {
    runTransaction: mocks.runTransaction,
    collection: vi.fn((col: string) => ({
      doc: vi.fn((docId: string) => col === 'SystemConfig' && docId === 'UsagePricing' ? defaultDoc : ({
        collection: vi.fn((subCol: string) => ({
          doc: vi.fn((subId: string) => subCol === 'Shipments' && subId === 'SH-1' ? shipmentDoc : defaultDoc),
        })),
      })),
    })),
    doc: vi.fn((path: string) => path === 'system_config/global_apis' ? { get: mocks.globalApisGet } : defaultDoc),
  },
}));

import { POST } from './route';

describe('POST /api/logistics/shipments/[id]/tracking-refresh — charge & rate limits', () => {
  const req = () => new NextRequest('http://localhost:3000/api/logistics/shipments/SH-1/tracking-refresh', { method: 'POST' });
  const ctx = { params: Promise.resolve({ id: 'SH-1' }) };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user-wh', userData: { company_code: 'COMP-A', branch: 'HQ', role: 'user', rank: '과장' } });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.checkParcelRequestLimit.mockResolvedValue({ ok: true });
    mocks.globalApisGet.mockResolvedValue({ exists: true, data: () => ({ tracking_enabled: true, tracking_api_key: 'test-key' }) });
    mocks.runTransaction.mockImplementation(async (cb: (tx: any) => Promise<any>) => cb(txMock));
  });

  it('1. 속도 제한 초과 시 429 및 Retry-After 헤더 반환', async () => {
    mocks.checkParcelRequestLimit.mockResolvedValueOnce({ ok: false, code: 'RATE_LIMITED', retryAfterSec: 42 });
    mocks.shipmentGet.mockResolvedValue({
      exists: true,
      data: () => ({ status: 'SHIPPED', branch_id: 'HQ', waybills: [{ tracking_number: '12345678', carrier_code: 'CJ' }] }),
    });

    const res = await POST(req(), ctx);
    const json = await res.json();
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('42');
    expect(json.code).toBe('RATE_LIMITED');
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
  });

  it('2. 잔액 부족 시 402 및 INSUFFICIENT_COINS 반환, 쓰기 0회', async () => {
    mocks.shipmentGet.mockResolvedValue({
      exists: true,
      data: () => ({ status: 'SHIPPED', branch_id: 'HQ', waybills: [{ tracking_number: '12345678', carrier_code: 'CJ' }] }),
    });

    mocks.runTransaction.mockRejectedValueOnce(Object.assign(new Error('코인이 부족합니다.'), { status: 402, code: 'INSUFFICIENT_COINS' }));

    const res = await POST(req(), ctx);
    const json = await res.json();
    expect(res.status).toBe(402);
    expect(json.code).toBe('INSUFFICIENT_COINS');
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
    expect(mocks.shipmentUpdate).not.toHaveBeenCalled();
  });

  it('3. 60초 이내 재호출 시 캐시 60초 그대로 200 반환 및 외부 호출 0회', async () => {
    mocks.shipmentGet.mockResolvedValue({
      exists: true,
      data: () => ({ status: 'SHIPPED', branch_id: 'HQ', tracking_status: 'IN_TRANSIT', tracking_checked_at: new Date(Date.now() - 30000), waybills: [{ tracking_number: '12345678', carrier_code: 'CJ', status: 'IN_TRANSIT' }] }),
    });

    const res = await POST(req(), ctx);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.cached).toBe(true);
    expect(mocks.checkParcelRequestLimit).not.toHaveBeenCalled();
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
    expect(mocks.shipmentUpdate).not.toHaveBeenCalled();
  });

  it('4. 정상 흐름: 코인 확인 후 어댑터 호출 및 출하 갱신 트랜잭션 커밋', async () => {
    mocks.shipmentGet.mockResolvedValue({
      exists: true,
      data: () => ({ status: 'SHIPPED', branch_id: 'HQ', waybills: [{ tracking_number: '12345678', carrier_code: 'CJ' }] }),
    });
    mocks.fetchWithTimeout.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ status: { code: 'delivered', is_final: true, label: '배송 완료' } }),
    });

    const res = await POST(req(), ctx);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.success).toBe(true);
    expect(json.tracking_status).toBe('DELIVERED');
    expect(mocks.fetchWithTimeout).toHaveBeenCalledTimes(1);
    expect(mocks.shipmentUpdate).toHaveBeenCalled();
  });

  it('5. 트랜잭션 안에서 출하가 사라졌으면 404·병합 쓰기 0·차감했으면 반환 1회', async () => {
    mocks.shipmentGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ status: 'SHIPPED', branch_id: 'HQ', waybills: [{ tracking_number: '12345678', carrier_code: 'CJ' }] }),
    });
    mocks.fetchWithTimeout.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ status: { code: 'delivered', is_final: true, label: '배송 완료' } }),
    });

    let txCallCount = 0;
    mocks.runTransaction.mockImplementation(async (cb: (tx: any) => Promise<any>) => {
      txCallCount++;
      if (txCallCount === 1) {
        return { charged: true, isReplay: false, mode: 'COIN', unitKey: 'unit_key_test_123', coins: 5 };
      }
      if (txCallCount === 2) {
        const deletedTxMock = { ...txMock, get: vi.fn(async () => ({ exists: false, data: () => null })) };
        return cb(deletedTxMock);
      }
      return { refunded: true, coins: 5 };
    });

    const res = await POST(req(), ctx);
    const json = await res.json();
    expect(res.status).toBe(404);
    expect(json.code).toBe('SHIPMENT_NOT_FOUND');
    expect(mocks.shipmentUpdate).not.toHaveBeenCalled();
    expect(txCallCount).toBe(3);
  });

  it('6. 속도 제한 초과 429 가 db 목 모양과 무관하게 항상 동작', async () => {
    mocks.checkParcelRequestLimit.mockResolvedValueOnce({
      ok: false,
      code: 'RATE_LIMITED',
      retryAfterSec: 42,
    });
    mocks.shipmentGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ status: 'SHIPPED', branch_id: 'HQ', waybills: [{ tracking_number: '12345678', carrier_code: 'CJ' }] }),
    });

    const res = await POST(req(), ctx);
    expect(res.status).toBe(429);
    expect(res.headers.get('Retry-After')).toBe('42');
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
    expect(mocks.runTransaction).not.toHaveBeenCalled();
  });
});
