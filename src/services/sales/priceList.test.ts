import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PriceListService, PriceListServiceError } from './priceList';
import { getFirestore } from 'firebase-admin/firestore';

vi.mock('firebase-admin/firestore', () => {
  const mockDbInstance: any = {};
  return {
    getFirestore: () => mockDbInstance,
    FieldValue: { serverTimestamp: () => 'SERVER_TIMESTAMP' },
    FieldPath: { documentId: () => '__name__' },
  };
});

describe('PriceListService — 단가표 Firestore CRUD 및 멱등/이력 서비스', () => {
  const company_code = 'COMP_TEST';
  const client_id = 'CLIENT_001';
  let mockDb: any;
  let mockDocs: Map<string, any>;
  const startAfterCalls: unknown[] = [];

  beforeEach(() => {
    mockDocs = new Map();
    // 기본 활성 거래처 모의
    mockDocs.set(`Companies/${company_code}/Clients/${client_id}`, {
      client_name: '테스트 거래처',
      is_deleted: false,
      status: 'ACTIVE',
    });

    const createDocRef = (path: string) => ({
      id: path.split('/').pop(),
      path,
      get: vi.fn().mockImplementation(async () => {
        const data = mockDocs.get(path);
        return { exists: Boolean(data), data: () => data, id: path.split('/').pop() };
      }),
      set: vi.fn().mockImplementation(async (data: any) => {
        mockDocs.set(path, data);
      }),
      update: vi.fn().mockImplementation(async (data: any) => {
        const existing = mockDocs.get(path) || {};
        mockDocs.set(path, { ...existing, ...data });
      }),
    });

    mockDb = {
      collection: (colName: string) => ({
        doc: (docId: string) => {
          const basePath = `${colName}/${docId}`;
          return {
            ...createDocRef(basePath),
            collection: (subCol: string) => ({
              doc: (subId: string) => createDocRef(`${basePath}/${subCol}/${subId}`),
              where: vi.fn().mockReturnThis(),
              limit: vi.fn().mockReturnThis(),
              orderBy: vi.fn().mockReturnThis(),
              startAfter: vi.fn().mockImplementation(function (this: unknown, c: unknown) { startAfterCalls.push(c); return this; }),
              get: vi.fn().mockImplementation(async () => {
                const prefix = `${basePath}/${subCol}/`;
                const docs = Array.from(mockDocs.entries())
                  .filter(([k]) => k.startsWith(prefix))
                  .map(([k, v]) => ({ id: k.split('/').pop(), data: () => v }));
                return { docs };
              }),
            }),
          };
        },
      }),
      runTransaction: async (cb: any) => {
        const tx = {
          get: async (ref: any) => ref.get(),
          set: (ref: any, data: any) => ref.set(data),
          update: (ref: any, data: any) => ref.update(data),
        };
        return cb(tx);
      },
    };

    const firestoreMod = getFirestore() as any;
    Object.assign(firestoreMod, mockDb);
  });

  it('신규 단가 등록 시 rev 1 생성 및 이력 기록', async () => {
    const res = await PriceListService.save({
      company_code,
      client_id,
      item_id: 'item_1',
      item_name: '센서 A',
      unit_price: 1200,
      expected_rev: 0,
      uid: 'user_1',
      masterItem: { id: 'item_1', sku_code: 'SKU-001', name: '센서 A' },
    });

    expect(res.rev).toBe(1);
    expect(res.priceId).toContain('CLIENT_001');
  });

  it('expected_rev 불일치 시 409 PRICE_REV_CONFLICT 에러 발생', async () => {
    // 먼저 1건 저장하여 rev 1 상태 만듦
    await PriceListService.save({
      company_code,
      client_id,
      item_id: 'item_1',
      unit_price: 1200,
      expected_rev: 0,
      uid: 'user_1',
      masterItem: { id: 'item_1', sku_code: 'SKU-001' },
    });

    // expected_rev 0으로 다시 저장 시도
    await expect(
      PriceListService.save({
        company_code,
        client_id,
        item_id: 'item_1',
        unit_price: 1300,
        expected_rev: 0,
        uid: 'user_2',
        masterItem: { id: 'item_1', sku_code: 'SKU-001' },
      })
    ).rejects.toThrow(PriceListServiceError);
  });

  it('동일한 멱등 키와 동일 요청 시 캐시된 결과 재생 (Review #7)', async () => {
    const params = {
      company_code,
      client_id,
      item_id: 'item_1',
      unit_price: 1200,
      expected_rev: 0,
      idempotency_key: 'idemp-1111',
      uid: 'user_1',
      masterItem: { id: 'item_1', sku_code: 'SKU-001' },
    };

    const first = await PriceListService.save(params);
    const second = await PriceListService.save(params);
    expect(second).toEqual(first);
  });

  it('동일한 멱등 키에 다른 요청 전달 시 409 IDEMPOTENCY_KEY_REUSED (Review #7)', async () => {
    await PriceListService.save({
      company_code,
      client_id,
      item_id: 'item_1',
      unit_price: 1200,
      expected_rev: 0,
      idempotency_key: 'idemp-2222',
      uid: 'user_1',
      masterItem: { id: 'item_1', sku_code: 'SKU-001' },
    });

    await expect(
      PriceListService.save({
        company_code,
        client_id,
        item_id: 'item_1',
        unit_price: 1500, // 단가 다름
        expected_rev: 0,
        idempotency_key: 'idemp-2222',
        uid: 'user_1',
        masterItem: { id: 'item_1', sku_code: 'SKU-001' },
      })
    ).rejects.toThrow(PriceListServiceError);
  });

  it('이미 시작된 기간은 삭제 불가 (409 PERIOD_ALREADY_STARTED, Review #2)', async () => {
    const saved = await PriceListService.save({
      company_code,
      client_id,
      item_id: 'item_1',
      unit_price: 1200,
      expected_rev: 0,
      uid: 'user_1',
      masterItem: { id: 'item_1', sku_code: 'SKU-001' },
    });

    await expect(
      PriceListService.deletePeriod(company_code, saved.priceId, 1, 1, 'user_1')
    ).rejects.toThrow(PriceListServiceError);
  });

  it('이력 조회: 문서 id 커서(startAfter)를 쓰고 200 미만이면 nextCursor 없음 (Review #16)', async () => {
    const base = `Companies/${company_code}/ClientPriceChanges`;
    mockDocs.set(`${base}/p_0001`, { price_id: 'p', action: 'CREATE' });
    mockDocs.set(`${base}/p_0002`, { price_id: 'p', action: 'UPDATE' });
    startAfterCalls.length = 0;
    const res = await PriceListService.getHistory(company_code, 'p', 'p_0000');
    expect(res.items.map(i => i.id)).toEqual(['p_0001', 'p_0002']);
    expect(res.nextCursor).toBeUndefined();
    expect(startAfterCalls).toEqual(['p_0000']);
  });
});
