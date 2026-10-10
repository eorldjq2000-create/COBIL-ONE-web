import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

let hasWritten = false;
const writtenUpdates: any[] = [];
const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  fetchWithTimeout: vi.fn(),
  shipmentGet: vi.fn(),
  shipmentUpdate: vi.fn(),
  globalApisGet: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/fetchWithTimeout', () => ({ fetchWithTimeout: mocks.fetchWithTimeout }));
vi.mock('@/lib/firebaseAdmin', () => ({
  db: {
    runTransaction: vi.fn(async (cb: (tx: any) => Promise<any>) =>
      cb({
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
      })
    ),
    collection: vi.fn(() => ({
      doc: vi.fn(() => ({
        collection: vi.fn((subCol: string) => ({
          doc: vi.fn(() =>
            subCol === 'Shipments'
              ? { get: mocks.shipmentGet, update: mocks.shipmentUpdate }
              : { get: vi.fn(async () => ({ exists: false, data: () => ({}) })), set: vi.fn(), update: vi.fn() }
          ),
        })),
      })),
    })),
    doc: vi.fn((p: string) =>
      p === 'system_config/global_apis'
        ? { get: mocks.globalApisGet }
        : { get: vi.fn(async () => ({ exists: false, data: () => ({}) })) }
    ),
  },
}));

import { POST } from './route';

describe('POST /api/logistics/shipments/[id]/tracking-refresh fields', () => {
  const req = () =>
    new NextRequest('http://localhost:3000/api/logistics/shipments/SH-1/tracking-refresh', {
      method: 'POST',
    });
  const ctx = { params: Promise.resolve({ id: 'SH-1' }) };

  beforeEach(() => {
    vi.clearAllMocks();
    hasWritten = false;
    writtenUpdates.length = 0;
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user-wh',
      userData: { company_code: 'COMP-A', branch: 'HQ', role: 'user', rank: '과장' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.shipmentUpdate.mockImplementation(async (data: any) => {
      hasWritten = true;
      writtenUpdates.push(data);
    });
    mocks.globalApisGet.mockResolvedValue({
      exists: true,
      data: () => ({ tracking_enabled: true, tracking_api_key: 'test-api-key' }),
    });
  });

  it('60초 안 재호출 시 200 cached:true, charged_coins: 0, fair_use: null, 외부 호출 0, 쓰기 0', async () => {
    mocks.shipmentGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        status: 'SHIPPED',
        branch_id: 'HQ',
        tracking_status: 'IN_TRANSIT',
        tracking_checked_at: new Date(Date.now() - 20000),
        waybills: [{ tracking_number: '12345678', carrier_code: 'CJ', status: 'IN_TRANSIT' }],
      }),
    });

    const res = await POST(req(), ctx);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.cached).toBe(true);
    expect(json.charged_coins).toBe(0);
    expect(json.fair_use).toBeNull();
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
    expect(hasWritten).toBe(false);
  });

  it('수동 모드 응답에는 charged_coins와 fair_use 키가 없다', async () => {
    mocks.globalApisGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({ tracking_enabled: false }),
    });
    mocks.shipmentGet.mockResolvedValueOnce({
      exists: true,
      data: () => ({
        status: 'SHIPPED',
        branch_id: 'HQ',
        waybills: [{ tracking_number: '12345678' }],
      }),
    });

    const res = await POST(req(), ctx);
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.mode).toBe('manual');
    expect('charged_coins' in json).toBe(false);
    expect('fair_use' in json).toBe(false);
    expect(mocks.fetchWithTimeout).not.toHaveBeenCalled();
    expect(hasWritten).toBe(false);
  });
});
