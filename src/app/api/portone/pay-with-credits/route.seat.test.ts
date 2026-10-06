import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { seedBilling, CC } from '@/lib/billing/testing/seedBilling';

const mocks = vi.hoisted(() => ({ verifyUser: vi.fn(), getAdminDb: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'SERVER_TIMESTAMP' } }));

import { POST } from './route';

type Db = ReturnType<typeof seedBilling>;

describe('POST /api/portone/pay-with-credits — 좌석 결제 (엄격 tx 가짜 DB)', () => {
  const postReq = (body: Record<string, unknown>) =>
    POST(new NextRequest('http://localhost/api/portone/pay-with-credits', { method: 'POST', body: JSON.stringify(body) }));
  const company = (db: Db) => db.store.get(`Companies/${CC}`)!;
  const idemKeys = (db: Db) => [...db.store.keys()].filter((k) => k.startsWith('IdempotencyKeys/'));
  const coreSeed = (credits: number, staff = 0) => {
    const db = seedBilling({
      company: { serviceCredits: credits, activeModules: { core: { status: 'ACTIVE' } } },
      pricing: { priceCore: 10000, seatPriceCore: 5000, seatIncludedCore: 5 }, staff,
    });
    mocks.getAdminDb.mockReturnValue(db);
    return db;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.verifyUser.mockResolvedValue({ uid: 'user-1', userData: { company_code: CC, role: 'master' } });
  });

  it('추가 좌석 금액을 차감하고 moduleSeats 를 필드 경로로 대입한다(점 키 문서 필드 아님)', async () => {
    const db = coreSeed(100000);
    const res = await postReq({ selectedModules: { core: true }, extraSeats: { core: 2 }, idempotencyKey: 'k-seat-ok' });
    expect(res.status).toBe(200);
    expect((await res.json()).remainingCredits).toBe(80000);
    expect(company(db).serviceCredits).toBe(80000);
    expect(company(db).moduleSeats.core).toEqual({ extra: 2, extraUnitPrice: 5000, pricingVersion: 'v0' });
    expect(Object.keys(company(db)).some((k) => k.includes('.'))).toBe(false);
    expect(company(db).planType).toBe('CUSTOM_MODULES');
  });

  it('정원 축소: 409 SEAT_BELOW_ASSIGNED, 잔액·개통·멱등 키 모두 변화 없음(쓰기 0회)', async () => {
    const db = seedBilling({
      company: { serviceCredits: 100000, activeModules: { core: { status: 'ACTIVE' }, sales: { status: 'ACTIVE' } } }, staff: 7,
    });
    mocks.getAdminDb.mockReturnValue(db);
    const res = await postReq({ selectedModules: { sales: true }, extraSeats: { sales: 0 }, idempotencyKey: 'k-cap-fail' });
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('SEAT_BELOW_ASSIGNED');
    expect(db.writes).toHaveLength(0);
    expect(company(db).serviceCredits).toBe(100000);
    expect(idemKeys(db)).toHaveLength(0);
  });

  it('잔액 부족: 400, 쓰기 0회', async () => {
    const db = coreSeed(15000);
    const res = await postReq({ selectedModules: { core: true }, extraSeats: { core: 2 }, idempotencyKey: 'k-poor' });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('부족합니다');
    expect(db.writes).toHaveLength(0);
  });

  it('트랜잭션이 커밋 직전에 실패하면 잔액·개통·멱등 키가 모두 그대로다', async () => {
    const db = coreSeed(100000);
    mocks.getAdminDb.mockReturnValue({
      collection: db.collection,
      runTransaction: (cb: (tx: unknown) => Promise<unknown>) => db.runTransaction(async (tx) => {
        await cb(tx);
        throw new Error('DEADLINE_EXCEEDED');
      }),
    });
    const res = await postReq({ selectedModules: { core: true }, extraSeats: { core: 2 }, idempotencyKey: 'k-mid-fail' });
    expect(res.status).toBeGreaterThanOrEqual(500);
    expect(db.writes).toHaveLength(0);
    expect(company(db).serviceCredits).toBe(100000);
    expect(company(db).moduleSeats).toBeUndefined();
    expect(idemKeys(db)).toHaveLength(0);
  });

  it('같은 키·다른 본문은 409, 같은 키·같은 본문은 원결과를 돌려주고 차감은 한 번뿐이다', async () => {
    const db = coreSeed(100000);
    const body = { selectedModules: { core: true }, extraSeats: { core: 2 }, idempotencyKey: 'k-same' };
    const first = await (await postReq(body)).json();
    const again = await postReq(body);
    expect(await again.json()).toEqual(first);
    expect(company(db).serviceCredits).toBe(80000);
    const other = await postReq({ ...body, extraSeats: { core: 3 } });
    expect(other.status).toBe(409);
    expect(company(db).serviceCredits).toBe(80000);
  });
});
