import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { seedBilling, CC } from '@/lib/billing/testing/seedBilling';

const mocks = vi.hoisted(() => ({ getAdminDb: vi.fn(), fetchWithTimeout: vi.fn(), verifyUser: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/fetchWithTimeout', () => ({ fetchWithTimeout: mocks.fetchWithTimeout }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'SERVER_TIMESTAMP' } }));

import { POST } from './route';
import { processSubscriptionPayment } from '../webhook/paymentProcessor';

const makeReq = (paymentId: string) =>
  new NextRequest('http://localhost:3000/api/portone/verify', { method: 'POST', body: JSON.stringify({ paymentId }) });

// 모든 DB 접근은 엄격 트랜잭션(읽기→쓰기 순서 강제) 위의 가짜 DB 로 한다.
const setup = (pending: Record<string, any>, opts: { staff?: number; payTotal?: number } = {}) => {
  const db = seedBilling({ pending: { 'pay-1': pending }, staff: opts.staff });
  mocks.getAdminDb.mockReturnValue(db);
  mocks.fetchWithTimeout.mockResolvedValue({
    ok: true,
    json: async () => ({ status: 'PAID', currency: 'KRW', amount: { total: opts.payTotal ?? 38000 }, customer: { id: 'user-1' } }),
  });
  return db;
};
const company = (db: ReturnType<typeof seedBilling>) => db.store.get(`Companies/${CC}`)!;
const pendingOf = (db: ReturnType<typeof seedBilling>) => db.store.get('PendingPayments/pay-1')!;

describe('POST /api/portone/verify — 좌석 결제 확정', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PORTONE_API_SECRET = 'test-portone-secret';
    delete process.env.NEXT_PUBLIC_PORTONE_STORE_ID;
    mocks.verifyUser.mockResolvedValue({ uid: 'user-1', userData: { company_code: CC }, status: 200 });
  });

  it('금액 위조: 결제 금액이 서버 금액과 다르면 400 이고 쓰기 0회', async () => {
    const db = setup({}, { payTotal: 100 });
    const res = await POST(makeReq('pay-1'));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('금액이 일치하지 않습니다');
    expect(db.writes).toHaveLength(0);
  });

  it('만료된 PendingPayment 는 개통하지 않고 환불 필요로 기록한다(회사 문서 변경 0)', async () => {
    const db = setup({ expires_at: new Date(Date.now() - 60000) });
    mocks.fetchWithTimeout.mockResolvedValue({
      ok: true,
      json: async () => ({ status: 'PAID', currency: 'KRW', amount: { total: 38000 }, paidAt: new Date().toISOString() }),
    });
    const res = await POST(makeReq('pay-1'));
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('EXPIRED_PAID_REFUND_REQUIRED');
    expect(pendingOf(db).status).toBe('EXPIRED_PAID_REFUND_REQUIRED');
    expect(db.writes.every((w) => w.path === 'PendingPayments/pay-1')).toBe(true);
    expect(company(db).activeModules).toBeUndefined();
  });

  it('이미 처리된 결제는 200 이고 쓰기 0회', async () => {
    const db = setup({ status: 'SUCCESS' });
    const res = await POST(makeReq('pay-1'));
    expect(res.status).toBe(200);
    expect((await res.json()).message).toContain('이미 처리된 결제입니다');
    expect(db.writes).toHaveLength(0);
  });

  it('정원 축소 개통 거부: 새 정원 < 배정 인원이면 409 SEAT_BELOW_ASSIGNED, 환불 상태만 기록하고 개통 쓰기 0', async () => {
    const db = setup({ extra_seats: { sales: 0 } }, { staff: 7 });
    const res = await POST(makeReq('pay-1'));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('SEAT_BELOW_ASSIGNED');
    expect(pendingOf(db).status).toBe('SEAT_BELOW_ASSIGNED_REFUND_REQUIRED');
    expect(db.writes.every((w) => w.path === 'PendingPayments/pay-1')).toBe(true);
    expect(company(db).moduleSeats).toBeUndefined();
  });

  it('밀려난(SUPERSEDED) 결제가 도착하면 개통하지 않고 환불 필요로 기록한다', async () => {
    const db = setup({ status: 'SUPERSEDED' });
    const res = await POST(makeReq('pay-1'));
    expect(res.status).toBe(409);
    expect((await res.json()).error).toBe('PAYMENT_SUPERSEDED');
    expect(pendingOf(db).status).toBe('SUPERSEDED_REFUND_REQUIRED');
    expect(company(db).activeModules).toBeUndefined();
  });

  it('정상: 모듈·좌석 필드 경로 대입, CUSTOM_MODULES, revision 증가, 이중 도착(웹훅)은 개통 1회', async () => {
    const db = setup({}, { staff: 2 });
    const res = await POST(makeReq('pay-1'));
    expect(res.status).toBe(200);
    const c = company(db);
    expect(c.planType).toBe('CUSTOM_MODULES');
    expect(c.activeModules.sales.status).toBe('ACTIVE');
    expect(c.moduleSeats.sales).toEqual({ extra: 1, extraUnitPrice: 3000, pricingVersion: 'v0' });
    expect(c.subscription_revision).toBe(1);
    expect(c.pending_payment_id).toBeNull();
    expect(pendingOf(db).status).toBe('SUCCESS');

    const activations = () => db.writes.filter((w) => w.path === `Companies/${CC}` && w.data?.activeModules).length;
    expect(activations()).toBe(1);
    // 같은 결제가 웹훅으로 한 번 더 도착
    await expect(processSubscriptionPayment({
      pendingData: pendingOf(db), paymentData: {}, paymentId: 'pay-1', amountPaid: 38000, endDate: new Date(),
    })).rejects.toThrow('Already processed');
    expect(activations()).toBe(1);
  });
});
