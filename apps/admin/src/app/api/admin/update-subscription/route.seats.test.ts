import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { POST } from './route';
import { verifyAdmin } from '@/lib/api-auth';
import { _resetRateLimitStore } from '@/lib/rateLimit';

vi.mock('@/lib/api-auth', () => ({ verifyAdmin: vi.fn() }));

const companyGet = vi.fn();
const pricingGet = vi.fn();
const usersGet = vi.fn();
const invitesGet = vi.fn();
const batchUpdate = vi.fn();
const batchSet = vi.fn();
const batchCommit = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((name: string) => {
      if (name === 'Companies') {
        return { doc: vi.fn((id: string) => ({
          get: companyGet, id, ref: { id },
          collection: vi.fn(() => ({ where: vi.fn(() => ({ get: invitesGet })) })),
        })) };
      }
      if (name === 'SystemConfig') return { doc: vi.fn(() => ({ get: pricingGet })) };
      return { where: vi.fn(() => ({ get: usersGet })), doc: vi.fn(() => ({ get: vi.fn(), ref: { id: 'x' } })) };
    }),
    batch: vi.fn(() => ({ update: batchUpdate, set: batchSet, commit: batchCommit })),
  },
}));

vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'TS') } }));

const snap = (rows: Record<string, unknown>[]) => ({ docs: rows.map((r) => ({ data: () => r, ref: { id: 'u' } })), forEach: () => {} });
const post = (body: Record<string, unknown>) => POST(new NextRequest('http://localhost:3000/api/admin/update-subscription', {
  method: 'POST', body: JSON.stringify({ targetType: 'company', targetId: 'c1', subscriptionStatus: 'ACTIVE', ...body }),
}));
const ACTIVE_SALES = { exists: true, data: () => ({ activeModules: { sales: { status: 'ACTIVE' } }, moduleSeats: { sales: { extra: 3 } } }) };

describe('update-subscription moduleSeats', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'a', userData: { role: 'admin' }, superAdmin: true, status: 200 } as any);
    companyGet.mockResolvedValue(ACTIVE_SALES);
    pricingGet.mockResolvedValue({ exists: true, data: () => ({ seatIncludedSales: 2 }) });
    usersGet.mockResolvedValue(snap([{}, {}, {}]));
    invitesGet.mockResolvedValue(snap([]));
    batchCommit.mockResolvedValue(undefined);
  });

  it('필드 경로로 대입하고 maxUsers 기존 동작을 유지한다', async () => {
    const res = await post({ activeModules: { sales: true }, maxUsers: 12, moduleSeats: { sales: { extra: 7 } } });
    expect(res.status).toBe(200);
    const companyCall = batchUpdate.mock.calls.find((c) => c[0].id === 'c1');
    expect(companyCall?.[1]['moduleSeats.sales']).toEqual({ extra: 7, extraUnitPrice: 0, pricingVersion: 'ADMIN' });
    expect(companyCall?.[1].moduleSeats).toBeUndefined();
    expect(companyCall?.[1]).toMatchObject({ maxUsers: 12, maxStaff: 12, staffLimit: 12 });
    expect(batchCommit).toHaveBeenCalledTimes(1);
  });

  it('구독하지 않은 모듈은 400, 쓰기 0', async () => {
    const res = await post({ activeModules: { sales: true }, moduleSeats: { hr: { extra: 1 } } });
    expect(res.status).toBe(400);
    expect(batchUpdate).not.toHaveBeenCalled();
    expect(batchSet).not.toHaveBeenCalled();
    expect(batchCommit).not.toHaveBeenCalled();
  });

  it('범위 밖 extra 는 400, 쓰기 0', async () => {
    const res = await post({ activeModules: { sales: true }, moduleSeats: { sales: { extra: 501 } } });
    expect(res.status).toBe(400);
    expect(batchUpdate).not.toHaveBeenCalled();
    expect(batchCommit).not.toHaveBeenCalled();
  });

  it('extra 를 줄여 정원 < 사용이면 409, 쓰기 0', async () => {
    usersGet.mockResolvedValue(snap([{}, {}, {}, {}, {}, {}]));
    const res = await post({ activeModules: { sales: true }, moduleSeats: { sales: { extra: 1 } } });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'SEAT_BELOW_ASSIGNED', module: 'sales', limit: 3, used: 6 });
    expect(batchUpdate).not.toHaveBeenCalled();
    expect(batchSet).not.toHaveBeenCalled();
    expect(batchCommit).not.toHaveBeenCalled();
  });

  it('관리자가 아니면 401/403, 쓰기 0', async () => {
    for (const status of [401, 403]) {
      vi.mocked(verifyAdmin).mockResolvedValue({ error: 'no', status });
      expect((await post({ moduleSeats: { sales: { extra: 1 } } })).status).toBe(status);
    }
    expect(batchUpdate).not.toHaveBeenCalled();
    expect(batchCommit).not.toHaveBeenCalled();
  });
});
