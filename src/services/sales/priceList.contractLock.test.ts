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

describe('PriceListService — 계약 단가 기간 잠금 삭제 (CONTRACT_LOCKED 409)', () => {
  const company_code = 'COMP_TEST';
  const client_id = 'CLIENT_001';
  const priceId = 'CLIENT_001|M%3AITEM_1';
  let mockDocs: Map<string, any>;
  let txUpdateSpy: ReturnType<typeof vi.fn>;
  let txSetSpy: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockDocs = new Map();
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

    txUpdateSpy = vi.fn((ref: any, data: any) => ref.update(data));
    txSetSpy = vi.fn((ref: any, data: any) => ref.set(data));

    const mockDb = {
      collection: (colName: string) => ({
        doc: (docId: string) => {
          const basePath = `${colName}/${docId}`;
          return {
            ...createDocRef(basePath),
            collection: (subCol: string) => ({
              doc: (subId: string) => createDocRef(`${basePath}/${subCol}/${subId}`),
            }),
          };
        },
      }),
      runTransaction: async (cb: any) => {
        const tx = {
          get: async (ref: any) => ref.get(),
          set: txSetSpy,
          update: txUpdateSpy,
        };
        return cb(tx);
      },
    };

    const firestoreMod = getFirestore() as any;
    Object.assign(firestoreMod, mockDb);
  });

  it('계약 기간 삭제 시 contractId 미지정 또는 불일치 시 409 CONTRACT_LOCKED 및 tx.update·tx.set 0회', async () => {
    const pricePath = `Companies/${company_code}/ClientPrices/${priceId}`;
    mockDocs.set(pricePath, {
      client_id,
      item_key: 'M:ITEM_1',
      rev: 1,
      periods: [
        {
          version: 1,
          unit_price: 1000,
          valid_from: '2099-01-01',
          valid_to: '2099-12-31',
          contract_id: 'CTR-100',
          contract_no: 'C-2026-001',
        },
      ],
    });

    // 1) contractId 미지정
    await expect(
      PriceListService.deletePeriod(company_code, priceId, 1, 1, 'user_1')
    ).rejects.toMatchObject({
      code: 'CONTRACT_LOCKED',
      status: 409,
      message: '계약으로 정해진 단가 기간은 계약 화면에서만 바꿀 수 있습니다.',
    });
    expect(txUpdateSpy).toHaveBeenCalledTimes(0);
    expect(txSetSpy).toHaveBeenCalledTimes(0);

    // 2) 다른 contractId 지정
    await expect(
      PriceListService.deletePeriod(company_code, priceId, 1, 1, 'user_1', undefined, 'CTR-OTHER')
    ).rejects.toMatchObject({
      code: 'CONTRACT_LOCKED',
      status: 409,
    });
    expect(txUpdateSpy).toHaveBeenCalledTimes(0);
    expect(txSetSpy).toHaveBeenCalledTimes(0);
  });

  it('같은 contractId 로 삭제 시 정상 삭제 1회 수행', async () => {
    const pricePath = `Companies/${company_code}/ClientPrices/${priceId}`;
    mockDocs.set(pricePath, {
      client_id,
      item_key: 'M:ITEM_1',
      rev: 1,
      periods: [
        {
          version: 1,
          unit_price: 1000,
          valid_from: '2099-01-01',
          valid_to: '2099-12-31',
          contract_id: 'CTR-100',
          contract_no: 'C-2026-001',
        },
      ],
    });

    const res = await PriceListService.deletePeriod(
      company_code,
      priceId,
      1,
      1,
      'user_1',
      undefined,
      'CTR-100'
    );

    expect(res.priceId).toBe(priceId);
    expect(res.rev).toBe(2);
    expect(txUpdateSpy).toHaveBeenCalledTimes(1);
    expect(txSetSpy).toHaveBeenCalledTimes(1);

    const updatedDoc = mockDocs.get(pricePath);
    expect(updatedDoc.periods).toEqual([]);
    expect(updatedDoc.rev).toBe(2);
  });

  it('계약 없는 기간 삭제는 contractId 없이도 기존 동작대로 정상 삭제', async () => {
    const pricePath = `Companies/${company_code}/ClientPrices/${priceId}`;
    mockDocs.set(pricePath, {
      client_id,
      item_key: 'M:ITEM_1',
      rev: 1,
      periods: [
        {
          version: 1,
          unit_price: 1000,
          valid_from: '2099-01-01',
          valid_to: '2099-12-31',
        },
      ],
    });

    const res = await PriceListService.deletePeriod(company_code, priceId, 1, 1, 'user_1');
    expect(res.rev).toBe(2);
    expect(txUpdateSpy).toHaveBeenCalledTimes(1);
    expect(txSetSpy).toHaveBeenCalledTimes(1);

    const updatedDoc = mockDocs.get(pricePath);
    expect(updatedDoc.periods).toEqual([]);
  });
});
