import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const m = vi.hoisted(() => ({
  verifyUser: vi.fn(), checkView: vi.fn(), checkWrite: vi.fn(), save: vi.fn(), list: vi.fn(), items: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: m.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: () => ({}) }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: m.checkWrite }));
vi.mock('@/utils/permissions/serverPermissions', () => ({ checkViewPermission: m.checkView }));
vi.mock('firebase-admin/firestore', () => ({ getFirestore: () => ({}) }));
vi.mock('@/lib/inventory/companyItems', () => ({ listCompanyItems: m.items }));
vi.mock('@/services/sales/priceList', async (orig) => {
  const actual = await orig<typeof import('@/services/sales/priceList')>();
  return { ...actual, PriceListService: { save: m.save, list: m.list } };
});

import { GET, POST } from './route';

const auth = (role = 'staff') => ({ status: 200, uid: 'u1', userData: { company_code: 'CC1', role } });
const post = (body: unknown) => POST(new NextRequest('http://x/api/sales/price-list', { method: 'POST', body: JSON.stringify(body) }));
const valid = { client_id: 'C1', item_id: 'ITEM1', unit_price: 1000, expected_rev: 0 };

describe('/api/sales/price-list 권한·입력 검증', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    m.verifyUser.mockResolvedValue(auth());
    m.checkView.mockResolvedValue(true);
    m.checkWrite.mockResolvedValue(true);
    m.items.mockResolvedValue([{ id: 'ITEM1', data: { sku_code: 'SKU1', item_name: '볼트' } }]);
    m.save.mockResolvedValue({ priceId: 'p', rev: 1 });
    m.list.mockResolvedValue({ items: [], nextCursor: undefined });
  });

  it('인증 실패 401 — 서비스 호출 0회', async () => {
    m.verifyUser.mockResolvedValue({ status: 401, error: 'Unauthorized' });
    expect((await post(valid)).status).toBe(401);
    expect(m.save).not.toHaveBeenCalled();
  });

  it('조회 권한(V) 없으면 403 PRICE_LIST_FORBIDDEN', async () => {
    m.checkView.mockResolvedValue(false);
    const res = await GET(new NextRequest('http://x/api/sales/price-list?client_id=C1'));
    expect(res.status).toBe(403);
    expect(m.list).not.toHaveBeenCalled();
  });

  it('쓰기(W)는 canWriteSales 만으로는 403 — canApproveOrders 도 필요', async () => {
    m.checkWrite.mockImplementation(async (_u: string, _c: string, key: string) => key === 'canWriteSales');
    expect((await post(valid)).status).toBe(403);
    expect(m.save).not.toHaveBeenCalled();
  });

  it('master 는 권한 조회 없이 통과, 신규 문서(expected_rev 0)는 201', async () => {
    m.verifyUser.mockResolvedValue(auth('master'));
    const res = await post(valid);
    expect(res.status).toBe(201);
    expect(m.checkWrite).not.toHaveBeenCalled();
  });

  it('본문의 company_code·금액 변조 필드는 무시되고 회사 코드는 토큰 값', async () => {
    await post({ ...valid, company_code: 'EVIL', total_price: 1, uid: 'evil' });
    const arg = m.save.mock.calls[0][0];
    expect(arg.company_code).toBe('CC1');
    expect(arg.uid).toBe('u1');
    expect(arg).not.toHaveProperty('total_price');
  });

  it.each([
    ['소수', { unit_price: 1.5 }], ['문자열', { unit_price: '1500' }], ['슬래시 거래처', { client_id: 'a/b' }],
    ['파이프 거래처', { client_id: 'a|b' }], ['점점', { client_id: '..' }], ['rev 음수', { expected_rev: -1 }],
  ])('잘못된 입력(%s)은 400 이고 저장 0회', async (_n, patch) => {
    const res = await post({ ...valid, ...patch });
    expect(res.status).toBe(400);
    expect(m.save).not.toHaveBeenCalled();
  });

  it('없는 품목은 404 ITEM_NOT_FOUND, 저장 0회', async () => {
    const res = await post({ ...valid, item_id: 'NOPE' });
    expect(res.status).toBe(404);
    expect(m.save).not.toHaveBeenCalled();
  });

  it('GET 은 client_id 필수 400', async () => {
    expect((await GET(new NextRequest('http://x/api/sales/price-list'))).status).toBe(400);
  });
});
