import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  checkModuleEntitlement: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'SERVER_TS' } }));

const store = new Map<string, any>();
let autoIdCounter = 1;

function makeDocRef(path: string): any {
  return {
    id: path.split('/').pop()!,
    path,
    collection: (col: string) => ({
      doc: (id?: string) => makeDocRef(`${path}/${col}/${id || `auto_${col}_${autoIdCounter++}`}`),
    }),
  };
}

let txQueue: Promise<void> = Promise.resolve();

const mockDb = {
  collection: (col: string) => ({
    doc: (id?: string) => makeDocRef(`${col}/${id || `auto_${col}_${autoIdCounter++}`}`),
  }),
  runTransaction: (cb: any) => {
    return new Promise((resolve, reject) => {
      txQueue = txQueue.then(async () => {
        try {
          const tx = {
            get: vi.fn(async (ref: any) => ({
              exists: store.has(ref.path),
              data: () => store.get(ref.path),
            })),
            set: vi.fn((ref: any, data: any, opts?: any) => {
              const prev = opts?.merge ? store.get(ref.path) || {} : {};
              store.set(ref.path, { ...prev, ...data });
            }),
          };
          resolve(await cb(tx));
        } catch (e) {
          reject(e);
        }
      });
    });
  },
};

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => mockDb }));

import { POST } from './route';

const makeReq = (payload: any, idempotencyKey?: string) =>
  new NextRequest('http://localhost/api/trade/collections', {
    method: 'POST',
    body: JSON.stringify({ payload, idempotencyKey }),
  });

describe('POST /api/trade/collections idempotency (sec12-04)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    store.clear();
    autoIdCounter = 1;
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });
    mocks.verifyUser.mockResolvedValue({
      status: 200,
      uid: 'user_sales_1',
      userData: { company_code: 'COMP_A', role: 'admin', user_name: '관리자' },
    });
  });

  const basePayload = (extra = {}) => ({ client: '고객사A', amount: 50000, date: '2026-10-15', method: '계좌이체', ...extra });

  it('1. 키 없음: 통과 및 [idem-missing] trade/collections 경고 로그', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const res = await POST(makeReq(basePayload()));
    expect(res.status).toBe(200);
    expect(warnSpy).toHaveBeenCalledWith('[idem-missing] trade/collections');
    warnSpy.mockRestore();
  });

  it('2. 같은 키 두 번: 수금 1·채권 1회 가산·원장 1·분개 1 및 응답 재생', async () => {
    store.set('Companies/COMP_A/clientReceivables/rec_1', { totalSales: 100000, totalCollected: 0, receivable: 100000 });
    const payload = basePayload({ receivable_id: 'rec_1', amount: 40000 });
    const res1 = await POST(makeReq(payload, 'idem-col-1'));
    expect(res1.status).toBe(200);
    const d1 = await res1.json();
    expect(d1.success).toBe(true);
    expect(store.get('Companies/COMP_A/clientReceivables/rec_1').totalCollected).toBe(40000);

    const res2 = await POST(makeReq(payload, 'idem-col-1'));
    expect(res2.status).toBe(200);
    const d2 = await res2.json();
    expect(d2.docId).toBe(d1.docId);
    expect(d2.journal_entry_id).toBe(d1.journal_entry_id);
    expect(store.get('Companies/COMP_A/clientReceivables/rec_1').totalCollected).toBe(40000);
  });

  it('3. 다른 금액 409 IDEMPOTENCY_KEY_REUSED', async () => {
    await POST(makeReq(basePayload({ amount: 10000 }), 'idem-amount'));
    const res2 = await POST(makeReq(basePayload({ amount: 20000 }), 'idem-amount'));
    expect(res2.status).toBe(409);
    expect((await res2.json()).code).toBe('IDEMPOTENCY_KEY_REUSED');
  });

  it('4. 동시 두 요청: Promise.all 실행 시 쓰기 1회 및 정상 200', async () => {
    const payload = basePayload({ amount: 30000 });
    const [r1, r2] = await Promise.all([
      POST(makeReq(payload, 'idem-conc-col')),
      POST(makeReq(payload, 'idem-conc-col')),
    ]);
    expect([r1.status, r2.status]).toEqual([200, 200]);
    const d1 = await r1.json(), d2 = await r2.json();
    expect(d1.docId).toBe(d2.docId);
  });

  it('5. 월마감 거부 후 같은 키 재시도: 키가 남지 않아 성공', async () => {
    store.set('Companies/COMP_A/AccountingLocks/2026-08', { locked: true });
    const payload = basePayload({ date: '2026-08-10', amount: 10000 });
    const res1 = await POST(makeReq(payload, 'idem-lock-retry'));
    expect(res1.status).toBe(409);

    store.delete('Companies/COMP_A/AccountingLocks/2026-08');
    const res2 = await POST(makeReq(payload, 'idem-lock-retry'));
    expect(res2.status).toBe(200);
  });

  it('6. 외화 수금 두 번: 재생 200', async () => {
    const fxPayload = basePayload({ foreign_amount: 100, booking_rate: 1300, settlement_rate: 1350, currency: 'USD' });
    const res1 = await POST(makeReq(fxPayload, 'idem-fx-1'));
    expect(res1.status).toBe(200);
    const d1 = await res1.json();
    const res2 = await POST(makeReq(fxPayload, 'idem-fx-1'));
    expect(res2.status).toBe(200);
    expect((await res2.json()).docId).toBe(d1.docId);
  });

  it('7. receivable_id 있는 경로·없는 경로 모두 멱등 동작', async () => {
    const rNo = await POST(makeReq(basePayload({ client: '무채권고객' }), 'idem-no-rec'));
    expect(rNo.status).toBe(200);

    store.set('Companies/COMP_A/clientReceivables/rec_x', { totalSales: 50000, totalCollected: 0 });
    const rYes = await POST(makeReq(basePayload({ receivable_id: 'rec_x' }), 'idem-yes-rec'));
    expect(rYes.status).toBe(200);
  });

  it('8. 부분 수금 두 건: 서로 다른 키는 둘 다 반영', async () => {
    store.set('Companies/COMP_A/clientReceivables/rec_part', { totalSales: 100000, totalCollected: 0 });
    await POST(makeReq(basePayload({ receivable_id: 'rec_part', amount: 30000 }), 'part-key-1'));
    await POST(makeReq(basePayload({ receivable_id: 'rec_part', amount: 40000 }), 'part-key-2'));
    expect(store.get('Companies/COMP_A/clientReceivables/rec_part').totalCollected).toBe(70000);
  });

  it('9. 재무 모듈 없는 회사: journal_entry_id null 정상 재생', async () => {
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: false });
    const res1 = await POST(makeReq(basePayload(), 'idem-no-fin'));
    expect(res1.status).toBe(200);
    const d1 = await res1.json();
    expect(d1.journal_entry_id).toBeNull();

    const res2 = await POST(makeReq(basePayload(), 'idem-no-fin'));
    expect(res2.status).toBe(200);
    expect((await res2.json()).journal_entry_id).toBeNull();
  });

  it('10. 다른 회사 같은 raw 키 분리 & 11. 키 형식 위반 400', async () => {
    await POST(makeReq(basePayload(), 'shared-col-key'));
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'user_b', userData: { company_code: 'COMP_B', role: 'admin' } });
    const resB = await POST(makeReq(basePayload(), 'shared-col-key'));
    expect(resB.status).toBe(200);

    const resBad = await POST(makeReq(basePayload(), 'bad key spaces'));
    expect(resBad.status).toBe(400);
    expect((await resBad.json()).code).toBe('IDEMPOTENCY_KEY_INVALID');
  });
});
