import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import crypto from 'crypto';

const mocks = vi.hoisted(() => ({ getAdminDb: vi.fn(), fetchWithTimeout: vi.fn() }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/fetchWithTimeout', () => ({ fetchWithTimeout: mocks.fetchWithTimeout }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') } }));

import { POST } from './route';
import { createFakeDb } from '@/lib/billing/testing/fakeDb';
import { kstEndOfDayAfter } from '@/lib/kst';

const MID_END = '2026-09-22T14:59:59.999Z';
const base64Secret = Buffer.from('mfkq9r8gabcdefghijklmnopqrstuvwxyz0123456789+/=').toString('base64');
const secretKey = Buffer.from(base64Secret, 'base64');

const run = async (paymentId: string, extra: Record<string, unknown>) => {
  const payload = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId } });
  const ts = Math.floor(Date.now() / 1000);
  const sig = crypto.createHmac('sha256', secretKey).update(`msg_mid.${ts}.${payload}`).digest('base64');
  const req = new NextRequest('http://localhost/api/portone/webhook', {
    method: 'POST',
    headers: { 'webhook-id': 'msg_mid', 'webhook-timestamp': String(ts), 'webhook-signature': `v1,${sig}` },
    body: payload,
  });
  mocks.fetchWithTimeout.mockResolvedValue({
    ok: true,
    json: vi.fn().mockResolvedValue({ status: 'PAID', currency: 'KRW', amount: { total: 3000 }, customer: { id: 'user-1' } }),
  });
  const db = createFakeDb({
    [`PendingPayments/${paymentId}`]: {
      type: 'subscription', expires_at: new Date(Date.now() + 1800000),
      status: 'PENDING', amount: 3000, company_code: 'COMP-A', uid: 'user-1', planType: 'BASIC', selectedPlan: 5, amount_source: 'server', ...extra,
    },
    'Companies/COMP-A': { subscriptionStatus: 'ACTIVE' },
    'Users/user-1': { company_code: 'COMP-A', role: 'master' },
  });
  mocks.getAdminDb.mockReturnValue(db);
  const res = await POST(req);
  expect(res.status).toBe(200);
  const call = db.writes.filter((w) => w.type === 'update').find((w) => w.data?.subscription_end_date);
  expect(call).toBeDefined();
  return call!.data.subscription_end_date as Date;
};

describe('POST /api/portone/webhook mid-term', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PORTONE_WEBHOOK_SECRET = `whsec_${base64Secret}`;
    process.env.PORTONE_API_SECRET = 'test_api_secret';
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-12T05:00:00Z'));
  });

  it('(a) mid_term pending → endDate = mid_term_end_date', async () => {
    try {
      const end = await run('pay_wh_mid', { mid_term: true, mid_term_end_date: MID_END });
      expect(end.getTime()).toBe(new Date(MID_END).getTime());
    } finally {
      vi.useRealTimers();
    }
  });

  it('(b) mid_term 없음 → 기존 오늘+1개월', async () => {
    try {
      const end = await run('pay_wh_plain', {});
      expect(end.getTime()).toBe(kstEndOfDayAfter(new Date(), { months: 1 }).getTime());
    } finally {
      vi.useRealTimers();
    }
  });
});
