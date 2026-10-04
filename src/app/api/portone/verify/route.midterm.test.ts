import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({ getAdminDb: vi.fn(), fetchWithTimeout: vi.fn(), verifyUser: vi.fn() }));
vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/fetchWithTimeout', () => ({ fetchWithTimeout: mocks.fetchWithTimeout }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') } }));

import { POST } from './route';
import { createFakeDb } from '@/lib/billing/testing/fakeDb';
import { kstEndOfDayAfter } from '@/lib/kst';

const MID_END = '2026-09-22T14:59:59.999Z';

const run = async (paymentId: string, extra: Record<string, unknown>) => {
  mocks.fetchWithTimeout.mockResolvedValue({
    ok: true, json: vi.fn().mockResolvedValue({ status: 'PAID', amount: { total: 3000 }, currency: 'KRW' }),
  });
  const db = createFakeDb({
    [`PendingPayments/${paymentId}`]: {
      type: 'subscription', expires_at: new Date(Date.now() + 1800000),
      status: 'PENDING', amount: 3000, company_code: 'COMP-A', uid: 'user-1', amount_source: 'server', ...extra,
    },
    'Companies/COMP-A': { subscriptionStatus: 'ACTIVE' },
    'Users/user-1': { company_code: 'COMP-A', role: 'master' },
  });
  mocks.getAdminDb.mockReturnValue(db);
  const res = await POST(new NextRequest('http://localhost:3000/api/portone/verify', { method: 'POST', body: JSON.stringify({ paymentId }) }));
  expect(res.status).toBe(200);
  const call = db.writes.filter((w) => w.type === 'update').find((w) => w.data?.subscription_end_date);
  expect(call).toBeDefined();
  return call!.data.subscription_end_date as Date;
};

describe('POST /api/portone/verify mid-term', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PORTONE_API_SECRET = 'test-portone-secret';
    mocks.verifyUser.mockResolvedValue({ uid: 'user-1', userData: { company_code: 'COMP-A' }, status: 200 });
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-09-12T05:00:00Z'));
  });

  it('(a) mid_term + 미래 만료일 → 그 날짜 유지', async () => {
    try {
      const end = await run('pay-mid', { mid_term: true, mid_term_end_date: MID_END });
      expect(end.getTime()).toBe(new Date(MID_END).getTime());
    } finally {
      vi.useRealTimers();
    }
  });

  it('(b) mid_term 없음 → 기존 오늘+1개월 경로', async () => {
    try {
      const end = await run('pay-plain', {});
      expect(end.getTime()).toBe(kstEndOfDayAfter(new Date(), { months: 1 }).getTime());
    } finally {
      vi.useRealTimers();
    }
  });
});
