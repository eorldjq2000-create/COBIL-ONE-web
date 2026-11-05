import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import crypto from 'crypto';
import { seedBilling, CC } from '@/lib/billing/testing/seedBilling';

const mocks = vi.hoisted(() => ({ getAdminDb: vi.fn(), fetchWithTimeout: vi.fn() }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/fetchWithTimeout', () => ({ fetchWithTimeout: mocks.fetchWithTimeout }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'SERVER_TIMESTAMP' } }));

import { POST } from './route';

type Db = ReturnType<typeof seedBilling>;

describe('POST /api/portone/webhook — 좌석 결제 확정 (엄격 tx 가짜 DB)', () => {
  const base64Secret = Buffer.from('mfkq9r8gabcdefghijklmnopqrstuvwxyz0123456789+/=').toString('base64');
  const secretKey = Buffer.from(base64Secret, 'base64');

  const makeReq = (paymentId: string) => {
    const payload = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId } });
    const ts = Math.floor(Date.now() / 1000);
    const sig = crypto.createHmac('sha256', secretKey).update(`msg_t.${ts}.${payload}`).digest('base64');
    return new NextRequest('http://localhost:3000/api/portone/webhook', {
      method: 'POST', body: payload,
      headers: { 'webhook-id': 'msg_t', 'webhook-timestamp': String(ts), 'webhook-signature': `v1,${sig}` },
    });
  };
  const paid = (extra: Record<string, unknown> = {}) => mocks.fetchWithTimeout.mockResolvedValue({
    ok: true, json: async () => ({ status: 'PAID', currency: 'KRW', amount: { total: 50000 }, customer: { id: 'user-1' }, ...extra }),
  });
  const company = (db: Db) => db.store.get(`Companies/${CC}`)!;
  const pending = (db: Db) => db.store.get('PendingPayments/pay-1')!;
  const use = (p: Record<string, any>, opts: { staff?: number; company?: Record<string, any> } = {}) => {
    const db = seedBilling({ pending: { 'pay-1': { amount: 50000, extra_seats: { sales: 2 }, ...p } }, ...opts });
    mocks.getAdminDb.mockReturnValue(db);
    return db;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PORTONE_WEBHOOK_SECRET = `whsec_${base64Secret}`;
    process.env.PORTONE_API_SECRET = 'test_api_secret';
    delete process.env.NEXT_PUBLIC_PORTONE_STORE_ID;
    paid();
  });

  it('planType 없는 신규 결제는 CUSTOM_MODULES(5명 고정 COMPANY_5 아님)로 개통하고 moduleSeats 를 쓴다', async () => {
    const db = use({});
    const res = await POST(makeReq('pay-1'));
    expect(res.status).toBe(200);
    expect(company(db).planType).toBe('CUSTOM_MODULES');
    expect(company(db)).not.toHaveProperty('maxStaff');
    expect(company(db).moduleSeats.sales.extra).toBe(2);
    expect(pending(db).status).toBe('SUCCESS');
  });

  it('갱신 웹훅은 기존 activeModules·moduleSeats 를 보존하고 기간만 연장한다', async () => {
    const moduleSeats = { sales: { extra: 3, extraUnitPrice: 5000, pricingVersion: 'v0' } };
    const activeModules = { sales: { status: 'ACTIVE' } };
    const db = seedBilling({
      company: { planType: 'CUSTOM_MODULES', auto_renew: true, billingKey: 'bil_1', moduleSeats, activeModules },
      pending: {
        'pay-renewal-test': {
          type: 'subscription',
          status: 'PENDING',
          amount_source: 'server',
          isRenewal: true,
          amount: 50000,
          selectedModules: { sales: true },
          uid: 'cust-1',
          company_code: CC,
          expires_at: new Date(Date.now() + 1800000),
        },
      },
      extra: { 'Users/cust-1': { company_code: CC } },
    });
    mocks.getAdminDb.mockReturnValue(db);
    paid({ customer: { id: 'cust-1' } });
    const res = await POST(makeReq('pay-renewal-test'));
    expect(res.status).toBe(200);
    expect(company(db).moduleSeats).toEqual(moduleSeats);
    expect(company(db).activeModules).toEqual(activeModules);
    expect(company(db).subscription_end_date).toBeInstanceOf(Date);
    expect(db.writes.some((w) => w.data?.activeModules || w.data?.['moduleSeats.sales.extra'] !== undefined)).toBe(false);
  });

  it('만료된 PendingPayment: 400, 환불 필요로 기록, 개통 쓰기 0', async () => {
    const db = use({ expires_at: new Date(Date.now() - 60000) });
    paid({ paidAt: new Date().toISOString() });
    const res = await POST(makeReq('pay-1'));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('Expired pending payment');
    expect(pending(db).status).toBe('EXPIRED_PAID_REFUND_REQUIRED');
    expect(db.writes.every((w) => w.path === 'PendingPayments/pay-1')).toBe(true);
  });

  it('이미 처리된 결제는 200 이고 쓰기 0회', async () => {
    const db = use({ status: 'SUCCESS' });
    const res = await POST(makeReq('pay-1'));
    expect(res.status).toBe(200);
    expect((await res.json()).message).toBe('Already processed payment');
    expect(db.writes).toHaveLength(0);
  });

  it('결제 고객(customer.id)과 pending.uid 가 다르면 거부, 쓰기 0회', async () => {
    const db = use({});
    paid({ customer: { id: 'someone-else' } });
    const res = await POST(makeReq('pay-1'));
    expect(res.status).toBe(403);
    expect(db.writes.filter((w) => w.path.startsWith('PendingPayments'))).toHaveLength(0);
    expect(db.writes.filter((w) => w.path.startsWith('System_DLQ'))).toHaveLength(1);
  });

  it('type 이 없는 PendingPayment 는 거부, 쓰기 0회', async () => {
    const db = use({ type: undefined });
    const res = await POST(makeReq('pay-1'));
    expect(res.status).toBe(400);
    expect(db.writes.filter((w) => w.path.startsWith('PendingPayments'))).toHaveLength(0);
    expect(db.writes.filter((w) => w.path.startsWith('System_DLQ'))).toHaveLength(1);
  });

  it('정원 축소: 200 으로 응답(재전송 방지)하되 환불 필요로 기록하고 개통 쓰기 0, 재도착해도 개통 안 함', async () => {
    const db = use({ extra_seats: { sales: 0 } }, { staff: 7 });
    const res = await POST(makeReq('pay-1'));
    expect(res.status).toBe(200);
    expect((await res.json()).code).toBe('SEAT_BELOW_ASSIGNED');
    expect(pending(db).status).toBe('SEAT_BELOW_ASSIGNED_REFUND_REQUIRED');
    await POST(makeReq('pay-1'));
    expect(db.writes.every((w) => w.path === 'PendingPayments/pay-1')).toBe(true);
    expect(company(db).activeModules).toBeUndefined();
  });
});
