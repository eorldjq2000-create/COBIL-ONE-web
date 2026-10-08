import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  getAdminDb: vi.fn(),
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));

import { POST } from './route';

const writes = { set: vi.fn(), update: vi.fn(), add: vi.fn(), delete: vi.fn() };

function setupDb(opts: {
  isolation?: boolean;
  warehouses?: Array<{ id: string; list_name?: string; branch_uid?: string; is_deleted?: boolean }>;
  itemsByWh?: Record<string, Array<{ id: string; sku_code: string; item_name?: string; quantity?: number; unit?: string; is_deleted?: boolean }>>;
}) {
  const isolation = opts.isolation ?? false;
  const whs = opts.warehouses ?? [{ id: 'WH-1', list_name: '중앙창고' }];
  const itemsMap = opts.itemsByWh ?? {};

  const db = {
    set: writes.set, update: writes.update, add: writes.add, delete: writes.delete,
    collection: (col: string) => ({
      set: writes.set, update: writes.update, add: writes.add,
      doc: (docId: string) => ({
        set: writes.set, update: writes.update, add: writes.add,
        get: async () => ({ exists: true, data: () => ({ branch_isolation: isolation }) }),
        collection: (subCol: string) => ({
          set: writes.set, update: writes.update, add: writes.add,
          limit: () => ({
            get: async () => ({ docs: whs.map((w) => ({ id: w.id, data: () => ({ ...w }) })) }),
          }),
          doc: (subId: string) => {
            const found = whs.find((w) => w.id === subId);
            return {
              set: writes.set, update: writes.update, add: writes.add,
              get: async () => ({ exists: Boolean(found), id: subId, data: () => (found ? { ...found } : undefined) }),
              collection: () => ({
                set: writes.set, update: writes.update, add: writes.add,
                where: (_f: string, _op: string, cands: string[]) => ({
                  limit: () => ({
                    get: async () => {
                      const matched = (itemsMap[subId] || []).filter((it) => cands.includes(it.sku_code));
                      return { docs: matched.map((it) => ({ id: it.id, data: () => ({ ...it }) })) };
                    },
                  }),
                }),
              }),
            };
          },
        }),
      }),
    }),
  };
  mocks.getAdminDb.mockReturnValue(db);
  return db;
}

const req = (body?: unknown) => new NextRequest('http://localhost:3000/api/inventory/scan-resolve', {
  method: 'POST',
  body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
});

describe('POST /api/inventory/scan-resolve', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.values(writes).forEach((w) => w.mockClear());
    setupDb({});
  });

  const assertZeroWrites = () => {
    expect(writes.set).toHaveBeenCalledTimes(0);
    expect(writes.update).toHaveBeenCalledTimes(0);
    expect(writes.add).toHaveBeenCalledTimes(0);
    expect(writes.delete).toHaveBeenCalledTimes(0);
  };

  it('401/403: 인증 실패 및 회사코드 누락 시 거부 (쓰기 0회)', async () => {
    mocks.verifyUser.mockResolvedValueOnce({ status: 401, error: 'Unauthorized' });
    expect((await POST(req({ code: 'SKU1' }))).status).toBe(401);
    mocks.verifyUser.mockResolvedValueOnce({ status: 200, uid: 'u1', userData: {} });
    expect((await POST(req({ code: 'SKU1' }))).status).toBe(403);
    assertZeroWrites();
  });

  it('400: 본문 없음, 비객체, 숫자/배열/객체/65자/공백 code 시 거부 (쓰기 0회)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'C1' } });
    expect((await POST(req())).status).toBe(400);
    expect((await POST(req('invalid-json'))).status).toBe(400);
    expect((await POST(req([]))).status).toBe(400);
    expect((await POST(req({ code: 12345 }))).status).toBe(400);
    expect((await POST(req({ code: ['A'] }))).status).toBe(400);
    expect((await POST(req({ code: { val: 'A' } }))).status).toBe(400);
    expect((await POST(req({ code: '   ' }))).status).toBe(400);
    expect((await POST(req({ code: 'A'.repeat(65) }))).status).toBe(400);
    expect((await POST(req({ code: 'SKU1', listId: '' }))).status).toBe(400);
    assertZeroWrites();
  });

  it('404: listId 미존재, 삭제됨, 지점 격리 시 404 NOT_FOUND (쓰기 0회)', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'u1', userData: { company_code: 'C1', role: 'staff', branch_uid: 'BR-1', allowed_branch_uids: ['BR-1'] },
    });
    setupDb({
      isolation: true,
      warehouses: [
        { id: 'WH-DEL', is_deleted: true, branch_uid: 'BR-1' },
        { id: 'WH-OTHER', branch_uid: 'BR-2' },
      ],
    });
    expect((await POST(req({ code: 'SKU1', listId: 'WH-NONE' }))).status).toBe(404);
    expect((await POST(req({ code: 'SKU1', listId: 'WH-DEL' }))).status).toBe(404);
    expect((await POST(req({ code: 'SKU1', listId: 'WH-OTHER' }))).status).toBe(404);
    assertZeroWrites();
  });

  it('200 FOUND: 정상 1건 조회 성공 (쓰기 0회)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'C1', role: 'admin' } });
    setupDb({ itemsByWh: { 'WH-1': [{ id: 'I-1', sku_code: 'SKU-001', item_name: '상품1', quantity: 5 }] } });
    const res = await POST(req({ code: 'SKU-001' }));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe('FOUND');
    expect(body.items).toHaveLength(1);
    assertZeroWrites();
  });

  it('200 AMBIGUOUS: 같은 SKU 2건 시 AMBIGUOUS 반환 (첫 건 미선택)', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'C1', role: 'admin' } });
    setupDb({
      itemsByWh: {
        'WH-1': [
          { id: 'I-1', sku_code: 'SKU-DUP', item_name: '품목1', quantity: 2 },
          { id: 'I-2', sku_code: 'SKU-DUP', item_name: '품목2', quantity: 3 },
        ],
      },
    });
    const res = await POST(req({ code: 'SKU-DUP' }));
    const body = await res.json();
    expect(body.status).toBe('AMBIGUOUS');
    expect(body.items).toHaveLength(2);
    assertZeroWrites();
  });

  it('200 GTIN 오류 체크: 체크디지트 오류 시 gtinValid:false 로 조회 수행', async () => {
    mocks.verifyUser.mockResolvedValue({ status: 200, uid: 'u1', userData: { company_code: 'C1', role: 'admin' } });
    setupDb({ itemsByWh: { 'WH-1': [{ id: 'I-GTIN', sku_code: '8801234567891', quantity: 1 }] } });
    const res = await POST(req({ code: '8801234567891' }));
    const body = await res.json();
    expect(body.status).toBe('FOUND');
    expect(body.gtinValid).toBe(false);
    assertZeroWrites();
  });

  it('200 삭제 품목 제외 및 지점 격리 동작 확인', async () => {
    mocks.verifyUser.mockResolvedValue({
      status: 200, uid: 'u1', userData: { company_code: 'C1', role: 'staff', branch_uid: 'BR-1', allowed_branch_uids: ['BR-1'] },
    });
    setupDb({
      isolation: true,
      warehouses: [
        { id: 'WH-MY', list_name: '내창고', branch_uid: 'BR-1' },
        { id: 'WH-OTHER', list_name: '타창고', branch_uid: 'BR-2' },
      ],
      itemsByWh: {
        'WH-MY': [{ id: 'I-DEL', sku_code: 'SKU-1', is_deleted: true }],
        'WH-OTHER': [{ id: 'I-OTHER', sku_code: 'SKU-1', quantity: 10 }],
      },
    });
    const res = await POST(req({ code: 'SKU-1' }));
    const body = await res.json();
    expect(body.status).toBe('NOT_FOUND');
    expect(body.items).toHaveLength(0);
    assertZeroWrites();
  });
});
