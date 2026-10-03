import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const m = vi.hoisted(() => ({ verifyUser: vi.fn(), checkView: vi.fn(), exists: vi.fn(), history: vi.fn(), paths: [] as string[] }));

vi.mock('@/lib/api-auth', () => ({ verifyUser: m.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => ({}) }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: vi.fn() }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: m.checkView }));
vi.mock('firebase-admin/firestore', () => {
  const ref = (p: string) => ({
    collection: (n: string) => ref(`${p}/${n}`), doc: (id: string) => ref(`${p}/${id}`),
    get: async () => { m.paths.push(p); return { exists: m.exists() }; },
  });
  return { getFirestore: () => ({ collection: (n: string) => ref(n) }) };
});
vi.mock('@/services/sales/priceList', async (orig) => {
  const actual = await orig<typeof import('@/services/sales/priceList')>();
  return { ...actual, PriceListService: { getHistory: m.history } };
});

import { GET } from './route';

const call = (priceId: string, qs = '') => GET(
  new NextRequest(`http://x/api/sales/price-list/${priceId}/history${qs}`), { params: Promise.resolve({ priceId }) },
);

describe('GET /api/sales/price-list/[priceId]/history', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.paths.length = 0;
    m.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'CC1', role: 'staff' } });
    m.checkView.mockResolvedValue(true);
    m.exists.mockReturnValue(true);
    m.history.mockResolvedValue({ items: [{ id: 'h1' }], nextCursor: 'h1' });
  });

  it('토큰 회사 경로로만 조회하고 커서를 서비스에 그대로 넘긴다 (Review #16 문서 id 커서)', async () => {
    const res = await call('C1|M:SKU1', '?cursor=abc');
    expect(res.status).toBe(200);
    expect(m.paths[0]).toBe('Companies/CC1/ClientPrices/C1|M:SKU1');
    expect(m.history).toHaveBeenCalledWith('CC1', 'C1|M:SKU1', 'abc');
    expect((await res.json()).nextCursor).toBe('h1');
  });

  it('다른 회사·없는 priceId 는 404 PRICE_NOT_FOUND 이고 이력 쿼리 0회', async () => {
    m.exists.mockReturnValue(false);
    const res = await call('X');
    expect(res.status).toBe(404);
    expect(m.history).not.toHaveBeenCalled();
  });

  it('조회 권한 없으면 403', async () => {
    m.checkView.mockResolvedValue(false);
    expect((await call('X')).status).toBe(403);
    expect(m.history).not.toHaveBeenCalled();
  });
});
