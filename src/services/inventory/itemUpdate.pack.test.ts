import { beforeEach, describe, expect, it, vi } from 'vitest';
import { updateInventoryItem, InvalidPackFieldsError } from './itemUpdate';

describe('itemUpdate packUnit validation', () => {
  let mockDocSnap: any;
  let mockDocRef: any;
  let mockTransaction: any;
  let mockAdminDb: any;

  beforeEach(() => {
    vi.clearAllMocks();
    mockDocSnap = {
      exists: true,
      data: () => ({
        company_code: 'COMP_A',
        item_name: '테스트 볼트',
        quantity: 100,
        safety_stock: 10,
        is_deleted: false,
      }),
    };
    mockDocRef = { id: 'ITEM_1' };
    mockTransaction = {
      get: vi.fn().mockResolvedValue(mockDocSnap),
      update: vi.fn(),
      set: vi.fn(),
    };
    const makeDocMock = (): any => ({
      collection: vi.fn(() => ({
        doc: vi.fn(() => makeDocMock()),
      })),
    });
    mockAdminDb = {
      collection: vi.fn(() => ({
        doc: vi.fn(() => ({
          collection: vi.fn(() => ({
            doc: vi.fn(() => ({
              collection: vi.fn(() => ({
                doc: vi.fn(() => mockDocRef),
              })),
            })),
          })),
        })),
      })),
      runTransaction: vi.fn().mockImplementation(async (cb) => cb(mockTransaction)),
    };
  });

  it('successfully updates pack_unit and pack_size', async () => {
    await updateInventoryItem({
      adminDb: mockAdminDb,
      company_code: 'COMP_A',
      listId: 'LIST_1',
      itemId: 'ITEM_1',
      updateData: {
        pack_unit: '박스',
        pack_size: 20,
      },
      uid: 'user_1',
      userName: '홍길동',
    });

    expect(mockTransaction.update).toHaveBeenCalledWith(
      mockDocRef,
      expect.objectContaining({
        pack_unit: '박스',
        pack_size: 20,
      })
    );
  });

  it('unsets pack fields when both are set to null', async () => {
    await updateInventoryItem({
      adminDb: mockAdminDb,
      company_code: 'COMP_A',
      listId: 'LIST_1',
      itemId: 'ITEM_1',
      updateData: {
        pack_unit: null,
        pack_size: null,
      },
      uid: 'user_1',
      userName: '홍길동',
    });

    expect(mockTransaction.update).toHaveBeenCalledWith(
      mockDocRef,
      expect.objectContaining({
        pack_unit: null,
        pack_size: null,
      })
    );
  });

  it('throws InvalidPackFieldsError when only pack_unit is provided', async () => {
    await expect(
      updateInventoryItem({
        adminDb: mockAdminDb,
        company_code: 'COMP_A',
        listId: 'LIST_1',
        itemId: 'ITEM_1',
        updateData: {
          pack_unit: '박스',
        },
        uid: 'user_1',
        userName: '홍길동',
      })
    ).rejects.toThrow(InvalidPackFieldsError);

    expect(mockTransaction.update).not.toHaveBeenCalled();
  });

  it('throws InvalidPackFieldsError when pack_size is invalid (< 2)', async () => {
    await expect(
      updateInventoryItem({
        adminDb: mockAdminDb,
        company_code: 'COMP_A',
        listId: 'LIST_1',
        itemId: 'ITEM_1',
        updateData: {
          pack_unit: '박스',
          pack_size: 1,
        },
        uid: 'user_1',
        userName: '홍길동',
      })
    ).rejects.toThrow(InvalidPackFieldsError);

    expect(mockTransaction.update).not.toHaveBeenCalled();
  });
});
