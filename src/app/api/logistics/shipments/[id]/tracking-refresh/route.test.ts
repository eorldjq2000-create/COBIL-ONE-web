import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

let hasWritten = false;
const writtenUpdates: any[] = [];
const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), checkWritePermission: vi.fn(), fetchWithTimeout: vi.fn(),
  shipmentGet: vi.fn(), shipmentUpdate: vi.fn(), globalApisGet: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/fetchWithTimeout', () => ({ fetchWithTimeout: mocks.fetchWithTimeout }));
vi.mock('@/lib/firebaseAdmin', () => ({
  db: {
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) => cb({
      get: vi.fn(async (ref: any) => {
        if (ref?.get === mocks.shipmentGet) {
          const prev = mocks.shipmentGet.mock.results.map((r: any) => r.value).filter((v: any) => v !== undefined);
          const snap = await ref.get();
          if (snap !== undefined) return snap;
          if (prev.length > 0) return prev[prev.length - 1];
        }
        return ref?.get ? ref.get() : { exists: false, data: () => ({}) };
      }),
      update: vi.fn((ref: any, data: any) => (ref?.update ? ref.update(data) : Promise.resolve())),
      set: vi.fn((ref: any, data: any, opts?: any) => (ref?.set ? ref.set(data, opts) : Promise.resolve())),
    })),
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn((subCol: string) => ({
          doc: vi.fn(() => subCol === 'Shipments'
            ? { get: mocks.shipmentGet, update: mocks.shipmentUpdate }
            : { get: vi.fn(async () => ({ exists: false, data: () => ({}) })), set: vi.fn(), update: vi.fn() }
          ),
        })),
      })),
    })),
    doc: vi.fn((p: string) => p === 'system_config/global_apis' ? { get: mocks.globalApisGet } : { get: vi.fn(async () => ({ exists: false, data: () => ({}) })) }),
  },
}));

import { POST } from './route';

describe('POST /api/logistics/shipments/[id]/tracking-refresh', () => {
  const req = () => new NextRequest('http://localhost:3000/api/logistics/shipments/SH-1/tracking-refresh', { method: 'POST' });
  const ctx = { params: Promise.resolve({ id: 'SH-1' }) };

  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    writtenUpdates.length = 0;
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'user-wh',
      userData: { company_code: 'COMP-A', branch: 'HQ', role: 'user', rank: '과장' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.shipmentUpdate.mockImplementation(async (data: any) => {
      hasWritten = true;
      writtenUpdates.push(data);
    });
    mocks.globalApisGet.mockResolvedValue({
      exists: true, data: () => ({ tracking_enabled: true, tracking_api_key: 'test-api-key' }),
    });
  });

  it('권한 없음/타 지점 접근 거부 시 403 및 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValueOnce({
      status: 200, uid: 'other',
      userData: { company_code: 'COMP-A', branch: 'BRANCH-B', role: 'user', rank: '사원' },
    });
    mocks.shipmentGet.mockResolvedValueOnce({
      exists: true, data: () => ({ status: 'SHIPPED', branch_id: 'HQ', waybills: [{ tracking_number: '12345678' }] }),
    });
    const res = await POST(req(), ctx);
    expect(res.status).toBe(403);
    expect(hasWritten).toBe(false);
  });

  it('취소(CANCELED) 문서는 409 반환 및 쓰기 0회', async () => {
    mocks.shipmentGet.mockResolvedValueOnce({
      exists: true, data: () => ({ status: 'CANCELED', branch_id: 'HQ', waybills: [{ tracking_number: '12345678' }] }),
    });
    const res = await POST(req(), ctx);
    expect(res.status).toBe(409);
    expect(hasWritten).toBe(false);
  });

  it('운송장 정보가 없으면 409 반환 및 쓰기 0회', async () => {
    mocks.shipmentGet.mockResolvedValueOnce({ exists: true, data: () => ({ status: 'SHIPPED', branch_id: 'HQ', waybills: [] }) });
    const res = await POST(req(), ctx);
    expect(res.status).toBe(409);
    expect(hasWritten).toBe(false);
  });

  it('60초 이내 재호출 시 외부 API 호출 없이 캐시 응답', async () => {
    mocks.shipmentGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        status: 'SHIPPED', branch_id: 'HQ', tracking_status: 'IN_TRANSIT',
        tracking_checked_at: new Date(Date.now() - 20000),
        waybills: [{ tracking_number: '12345678', carrier_code: 'CJ', status: 'IN_TRANSIT' }],
      }),
    });
    const res = await POST(req(), ctx);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.cached).toBe(true);
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
    expect(hasWritten).toBe(false);
  });

  it('manual 모드인 경우 200 {mode: manual} 반환 및 쓰기/외부호출 0회', async () => {
    mocks.globalApisGet.mockResolvedValueOnce({ exists: true, data: () => ({ tracking_enabled: false }) });
    mocks.shipmentGet.mockResolvedValueOnce({
      exists: true, data: () => ({ status: 'SHIPPED', branch_id: 'HQ', waybills: [{ tracking_number: '12345678' }] }),
    });
    const res = await POST(req(), ctx);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.mode).toBe('manual');
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
    expect(hasWritten).toBe(false);
  });

  it('tracking_enabled true이나 키 공백 시 manual 판정 및 쓰기 0회', async () => {
    mocks.globalApisGet.mockResolvedValueOnce({ exists: true, data: () => ({ tracking_enabled: true, tracking_api_key: '   ' }) });
    mocks.shipmentGet.mockResolvedValueOnce({
      exists: true, data: () => ({ status: 'SHIPPED', branch_id: 'HQ', waybills: [{ tracking_number: '12345678' }] }),
    });
    const res = await POST(req(), ctx);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.mode).toBe('manual');
    expect(hasWritten).toBe(false);
  });

  it('외부 API 5xx/타임아웃 시 UNKNOWN 상태 및 기존 상태 유지', async () => {
    mocks.fetchWithTimeout.mockResolvedValueOnce({ ok: false, status: 502 });
    mocks.shipmentGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        status: 'SHIPPED', branch_id: 'HQ',
        waybills: [{ tracking_number: '12345678', carrier_code: 'CJ', status: 'REGISTERED' }],
      }),
    });
    const res = await POST(req(), ctx);
    expect(res.status).toBe(200);
    expect(hasWritten).toBe(true);
    expect(writtenUpdates[0].waybills[0].status).toBe('REGISTERED');
  });

  it('응답이 배송완료 시 요약 DELIVERED 및 shipment status 불변', async () => {
    mocks.fetchWithTimeout.mockResolvedValueOnce({
      ok: true, json: async () => ({ status: { code: 'delivered', is_final: true, label: '배송 완료' } }),
    });
    mocks.shipmentGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ status: 'SHIPPED', branch_id: 'HQ', waybills: [{ tracking_number: '12345678', carrier_code: 'CJ' }] }),
    });
    const res = await POST(req(), ctx);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.tracking_status).toBe('DELIVERED');
    expect(writtenUpdates[0].tracking_status).toBe('DELIVERED');
    expect(writtenUpdates[0].status).toBeUndefined(); // D7 status 불변
  });

  it('다박스 중 일부만 배송완료 시 요약은 IN_TRANSIT', async () => {
    mocks.fetchWithTimeout
      .mockResolvedValueOnce({ ok: true, json: async () => ({ status: { code: 'delivered', is_final: true, label: '배송 완료' } }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ status: { code: 'in_transit', label: '간선상차' }, events: [{}] }) });
    mocks.shipmentGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        status: 'SHIPPED', branch_id: 'HQ',
        waybills: [{ tracking_number: '11112222', carrier_code: 'CJ' }, { tracking_number: '33334444', carrier_code: 'CJ' }],
      }),
    });
    const res = await POST(req(), ctx);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.tracking_status).toBe('IN_TRANSIT');
    expect(writtenUpdates[0].tracking_status).toBe('IN_TRANSIT');
  });
});
