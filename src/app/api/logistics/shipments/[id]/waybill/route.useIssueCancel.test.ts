import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { DELETE } from './route';
import { StrictTransaction } from '@/lib/billing/testing/strictTx';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));

function createMockDb(initialWaybills: any[]) {
  const store = new Map<string, any>([
    ['Companies/CO01/Shipments/sh1', {
      order_status: 'READY',
      status: 'READY',
      branch_uid: 'br-hq',
      parcel_issue_pending: 0,
      waybills: initialWaybills,
    }],
  ]);

  const makeRef = (p: string): any => ({
    path: p,
    id: p.split('/').pop() || '',
    get: async () => ({ id: p.split('/').pop() || '', exists: store.has(p), data: () => store.get(p) || {} }),
    collection: (sub: string) => ({
      doc: (id: string) => makeRef(`${p}/${sub}/${id}`),
    }),
  });

  return {
    store,
    collection: (col: string) => ({ doc: (id: string) => makeRef(`${col}/${id}`) }),
    doc: (p: string) => makeRef(p),
    runTransaction: async (fn: any) => fn(new StrictTransaction({
      get: async (r: any) => {
        const p = r?.path || r;
        if (typeof p !== 'string') return { exists: false, docs: [], data: () => ({}) };
        return { id: p.split('/').pop() || '', exists: store.has(p), docs: [], data: () => store.get(p) || {} };
      },
      set: (r: any, d: any, o?: any) => {
        store.set(r?.path || r, o?.merge ? { ...(store.get(r?.path || r) || {}), ...d } : d);
      },
      update: (r: any, d: any) => {
        store.set(r?.path || r, { ...(store.get(r?.path || r) || {}), ...d });
      },
    })),
  };
}

describe('DELETE waybill route - USE_ISSUE_CANCEL checks', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'u1',
      userData: { company_code: 'CO01', branch: 'br-hq', role: 'admin', rank: '사원' },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
  });

  it('issued_via: "epost" 송장 DELETE 시 409 USE_ISSUE_CANCEL 발생 및 쓰기 0', async () => {
    const db = createMockDb([
      { tracking_number: 'TRACK-EPOST', carrier_code: 'CJ', boxes: 1, issued_via: 'epost' },
    ]);
    const { db: realDb } = await import('@/lib/firebaseAdmin');
    const origRunTx = realDb.runTransaction;
    const origCol = realDb.collection;
    realDb.runTransaction = db.runTransaction;
    realDb.collection = db.collection;

    try {
      const req = new NextRequest('http://localhost/api/logistics/shipments/sh1/waybill?tracking_number=TRACK-EPOST', {
        method: 'DELETE',
      });
      const res = await DELETE(req, { params: Promise.resolve({ id: 'sh1' }) });
      expect(res.status).toBe(409);
      const json = await res.json();
      expect(json.code).toBe('USE_ISSUE_CANCEL');

      const ship = db.store.get('Companies/CO01/Shipments/sh1');
      expect(ship.waybills.length).toBe(1);
    } finally {
      realDb.runTransaction = origRunTx;
      realDb.collection = origCol;
    }
  });

  it('issued_via 없는 송장 DELETE 시 정상 삭제', async () => {
    const db = createMockDb([
      { tracking_number: 'TRACK-LEGACY', carrier_code: 'CJ', boxes: 1 },
    ]);
    const { db: realDb } = await import('@/lib/firebaseAdmin');
    const origRunTx = realDb.runTransaction;
    const origCol = realDb.collection;
    realDb.runTransaction = db.runTransaction;
    realDb.collection = db.collection;

    try {
      const req = new NextRequest('http://localhost/api/logistics/shipments/sh1/waybill?tracking_number=TRACK-LEGACY', {
        method: 'DELETE',
      });
      const res = await DELETE(req, { params: Promise.resolve({ id: 'sh1' }) });
      expect(res.status).toBe(200);

      const ship = db.store.get('Companies/CO01/Shipments/sh1');
      expect(ship.waybills.length).toBe(0);
    } finally {
      realDb.runTransaction = origRunTx;
      realDb.collection = origCol;
    }
  });

  it('issued_via: "manual" 송장 DELETE 시 정상 삭제', async () => {
    const db = createMockDb([
      { tracking_number: 'TRACK-MANUAL', carrier_code: 'CJ', boxes: 1, issued_via: 'manual' },
    ]);
    const { db: realDb } = await import('@/lib/firebaseAdmin');
    const origRunTx = realDb.runTransaction;
    const origCol = realDb.collection;
    realDb.runTransaction = db.runTransaction;
    realDb.collection = db.collection;

    try {
      const req = new NextRequest('http://localhost/api/logistics/shipments/sh1/waybill?tracking_number=TRACK-MANUAL', {
        method: 'DELETE',
      });
      const res = await DELETE(req, { params: Promise.resolve({ id: 'sh1' }) });
      expect(res.status).toBe(200);

      const ship = db.store.get('Companies/CO01/Shipments/sh1');
      expect(ship.waybills.length).toBe(0);
    } finally {
      realDb.runTransaction = origRunTx;
      realDb.collection = origCol;
    }
  });
});
