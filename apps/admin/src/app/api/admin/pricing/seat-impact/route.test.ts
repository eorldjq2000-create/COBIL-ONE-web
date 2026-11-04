import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';
import { verifyAdmin } from '@/lib/api-auth';

vi.mock('@/lib/api-auth', () => ({ verifyAdmin: vi.fn() }));

const companiesGet = vi.fn();
const usersGet = vi.fn();
const write = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn((name: string) => {
      if (name === 'Companies') {
        return {
          where: vi.fn(() => ({ get: companiesGet })),
          set: write, update: write,
          doc: vi.fn(() => ({ collection: vi.fn(() => ({ where: vi.fn(() => ({ get: async () => ({ docs: [] }) })) })) })),
        };
      }
      return { where: vi.fn(() => ({ get: usersGet })), set: write, update: write };
    }),
    batch: vi.fn(() => ({ update: write, set: write, commit: write })),
  },
}));

const company = (id: string, extra: number, activeStatus = 'ACTIVE') => ({
  id, data: () => ({ company_name: `name-${id}`, activeModules: { sales: { status: activeStatus } }, moduleSeats: { sales: { extra } } }),
});
const req = (qs: string) => GET(new NextRequest(`http://localhost:3000/api/admin/pricing/seat-impact?${qs}`));

describe('GET /api/admin/pricing/seat-impact', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'a', userData: { role: 'admin' }, status: 200 });
    usersGet.mockResolvedValue({ docs: [{}, {}, {}, {}].map(() => ({ data: () => ({}) })) });
  });

  it('새 포함 인원 기준 정원 < 사용인 회사만 반환한다 (읽기 전용)', async () => {
    companiesGet.mockResolvedValue({ docs: [company('big', 5), company('tight', 0)] });
    const res = await req('seatIncluded_sales=3');
    expect(res.status).toBe(200);
    expect((await res.json()).companies).toEqual([
      { code: 'tight', name: 'name-tight', modules: [{ module: 'sales', limit: 3, used: 4 }] },
    ]);
    expect(write).not.toHaveBeenCalled();
  });

  it('구독 중이 아닌 모듈 회사는 제외한다', async () => {
    companiesGet.mockResolvedValue({ docs: [company('exp', 0, 'EXPIRED')] });
    expect((await (await req('seatIncluded_sales=1')).json()).companies).toEqual([]);
    expect(write).not.toHaveBeenCalled();
  });

  it('ACTIVE 조건으로만 조회한다 (ACTIVE 아닌 회사는 쿼리에서 제외)', async () => {
    companiesGet.mockResolvedValue({ docs: [] });
    const { adminDb } = await import('@/lib/firebase-admin');
    await req('seatIncluded_sales=1');
    const where = vi.mocked(adminDb.collection).mock.results[0].value.where;
    expect(where).toHaveBeenCalledWith('subscriptionStatus', '==', 'ACTIVE');
  });

  it('관리자가 아니면 401/403 이고 DB 를 건드리지 않는다', async () => {
    for (const status of [401, 403]) {
      vi.mocked(verifyAdmin).mockResolvedValue({ error: 'no', status });
      expect((await req('seatIncluded_sales=1')).status).toBe(status);
    }
    expect(companiesGet).not.toHaveBeenCalled();
    expect(write).not.toHaveBeenCalled();
  });
});
