import { describe, it, expect } from 'vitest';
import {
  encodeCursor,
  decodeCursor,
  isValidDocId,
  listEntity,
  getEntity,
} from './entityQuery';

describe('entityQuery - Cursor and ID validation', () => {
  it('encodeCursor and decodeCursor work for general entities', () => {
    const rawId = 'client_123';
    const cursor = encodeCursor(rawId);
    expect(cursor).toBe('Y2xpZW50XzEyMw');
    const decoded = decodeCursor(cursor, false, 'c1');
    expect(decoded).toBe(rawId);
  });

  it('decodeCursor rejects broken base64 or illegal chars', () => {
    expect(decodeCursor('!!!broken', false, 'c1')).toBeNull();
    // decode contains '..'
    const dotDotCursor = encodeCursor('../secret');
    expect(decodeCursor(dotDotCursor, false, 'c1')).toBeNull();
    // general cursor contains '/'
    const slashCursor = encodeCursor('a/b');
    expect(decodeCursor(slashCursor, false, 'c1')).toBeNull();
  });

  it('decodeCursor validates item cursor path rules', () => {
    const validItemPath = 'Companies/c1/Lists/L1/Items/I1';
    const cursor = encodeCursor(validItemPath);
    expect(decodeCursor(cursor, true, 'c1')).toBe(validItemPath);

    // other company path
    const otherCompPath = 'Companies/other/Lists/L1/Items/I1';
    expect(decodeCursor(encodeCursor(otherCompPath), true, 'c1')).toBeNull();

    // invalid structure
    const invalidPath = 'Companies/c1/SalesOrders/S1/Items/I1';
    expect(decodeCursor(encodeCursor(invalidPath), true, 'c1')).toBeNull();
  });

  it('isValidDocId validates IDs according to rules', () => {
    expect(isValidDocId('client_01', false)).toBe(true);
    expect(isValidDocId('a/b', false)).toBe(false);
    expect(isValidDocId('..', false)).toBe(false);
    expect(isValidDocId('.', false)).toBe(false);
    expect(isValidDocId('__secret__', false)).toBe(false);
    expect(isValidDocId('a'.repeat(201), false)).toBe(false);

    // items require '~'
    expect(isValidDocId('no_tilde', true)).toBe(false);
    expect(isValidDocId('L1~I1', true)).toBe(true);
    expect(isValidDocId('L1~I1~extra', true)).toBe(false);
    expect(isValidDocId('a/b~I1', true)).toBe(false);
  });
});

describe('entityQuery - listEntity and getEntity', () => {
  it('listEntity filters is_deleted and returns cursor when limit matches', async () => {
    const mockDocs = [
      { id: 'c1', data: () => ({ name: 'Client 1' }) },
      { id: 'c2', data: () => ({ name: 'Client 2', is_deleted: true }) },
      { id: 'c3', data: () => ({ name: 'Client 3' }) },
    ];
    const mockDb = {
      collection: () => ({
        doc: () => ({
          collection: () => ({
            orderBy: () => ({
              limit: (lim: number) => ({
                get: async () => ({ docs: mockDocs.slice(0, lim) }),
              }),
            }),
          }),
        }),
      }),
    };

    const res = await listEntity(mockDb, 'comp1', 'clients', { limit: 2 });
    expect(res.scanned).toBe(2);
    expect(res.docs).toHaveLength(1);
    expect(res.docs[0].id).toBe('c1');
    expect(res.nextCursor).toBe(encodeCursor('c2'));
  });

  it('listEntity for items excludes non-matching path but counts them in scanned', async () => {
    const mockDocs = [
      {
        id: 'item1',
        ref: { path: 'Companies/c1/Lists/L1/Items/item1' },
        data: () => ({ company_code: 'c1', name: 'Item 1' }),
      },
      {
        id: 'order_item',
        ref: { path: 'Companies/c1/SalesOrders/s1/Items/order_item' },
        data: () => ({ company_code: 'c1', name: 'Wrong Path' }),
      },
      {
        id: 'item2',
        ref: { path: 'Companies/c1/Lists/L1/Items/item2' },
        data: () => ({ company_code: 'c1', is_deleted: true }),
      },
    ];

    const mockDb = {
      collectionGroup: () => ({
        where: () => ({
          orderBy: () => ({
            limit: () => ({
              get: async () => ({ docs: mockDocs }),
            }),
          }),
        }),
      }),
    };

    const res = await listEntity(mockDb, 'c1', 'items', { limit: 3 });
    expect(res.scanned).toBe(3);
    expect(res.docs).toHaveLength(1);
    expect(res.docs[0].id).toBe('item1');
    expect(res.docs[0].listId).toBe('L1');
    expect(res.nextCursor).toBe(encodeCursor(mockDocs[2].ref.path));
  });

  it('getEntity retrieves document and respects is_deleted and company_code', async () => {
    const mockDb = {
      collection: (col: string) => ({
        doc: (id: string) => {
          if (col === 'Companies') {
            return {
              collection: (subCol: string) => {
                if (subCol === 'Clients') {
                  return {
                    doc: (clientId: string) => ({
                      get: async () => ({
                        exists: clientId === 'valid',
                        id: clientId,
                        data: () => ({ name: 'Valid Client' }),
                      }),
                    }),
                  };
                }
                if (subCol === 'Lists') {
                  return {
                    doc: (listId: string) => ({
                      collection: (subSubCol: string) => ({
                        doc: (itemId: string) => ({
                          get: async () => ({
                            exists: listId === 'L1' && itemId === 'I1',
                            id: itemId,
                            data: () => ({ company_code: 'c1', name: 'Valid Item' }),
                          }),
                        }),
                      }),
                    }),
                  };
                }
                return {};
              },
            };
          }
          return {};
        },
      }),
    };

    const client = await getEntity(mockDb, 'c1', 'clients', 'valid');
    expect(client?.id).toBe('valid');
    expect(client?.data.name).toBe('Valid Client');

    const item = await getEntity(mockDb, 'c1', 'items', 'L1~I1');
    expect(item?.id).toBe('L1~I1');
    expect(item?.listId).toBe('L1');

    const invalidItem = await getEntity(mockDb, 'c1', 'items', 'no_tilde');
    expect(invalidItem).toBeNull();
  });
});
