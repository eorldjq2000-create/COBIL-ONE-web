import { describe, it, expect } from 'vitest';
import {
  PUBLIC_API_ENTITIES,
  PUBLIC_API_SCOPES,
  toKstIso,
  toApiObject,
} from './entityView';

describe('entityView', () => {
  it('exports entities and scopes', () => {
    expect(PUBLIC_API_ENTITIES).toHaveLength(5);
    expect(PUBLIC_API_SCOPES).toEqual([
      'read:items',
      'read:clients',
      'read:sales-orders',
      'read:purchase-orders',
      'read:journal-entries',
    ]);
  });

  describe('toKstIso', () => {
    const utcIso = '2026-10-08T15:30:00Z';
    const expectedKst = '2026-10-09T00:30:00+09:00';
    const dateObj = new Date(utcIso);
    const epochMs = dateObj.getTime();
    const sec = Math.floor(epochMs / 1000);

    it.each([
      ['Date instance', dateObj],
      ['ISO string', utcIso],
      ['epoch ms', epochMs],
      ['{ seconds, nanoseconds }', { seconds: sec, nanoseconds: 0 }],
      ['{ _seconds, _nanoseconds }', { _seconds: sec, _nanoseconds: 0 }],
      ['Firestore-like Timestamp', { toDate: () => dateObj }],
    ])('converts %s to KST ISO (+09:00)', (_, val) => {
      expect(toKstIso(val)).toBe(expectedKst);
    });

    it('returns null on invalid input', () => {
      expect(toKstIso(null)).toBeNull();
      expect(toKstIso(undefined)).toBeNull();
      expect(toKstIso('invalid-date')).toBeNull();
      expect(toKstIso(NaN)).toBeNull();
    });
  });

  describe('toApiObject', () => {
    it('throws on unknown entity', () => {
      expect(() => toApiObject('unknown' as any, '1', {})).toThrow(/Unknown entity/);
    });

    it('returns null when document is deleted or invalid', () => {
      expect(toApiObject('items', '1', { is_deleted: true })).toBeNull();
      expect(toApiObject('items', '1', null as any)).toBeNull();
    });

    it('excludes sensitive fields from output', () => {
      const data = {
        sku_code: 'SKU1',
        item_name: '상품',
        password: 'pass',
        token: 'tok',
        _private: 'priv',
        account_number: '1234',
        resident_id: '9999',
        card_number: '5555',
      };
      const res = toApiObject('items', 'i1', data);
      expect(res).not.toBeNull();
      expect(res).not.toHaveProperty('password');
      expect(res).not.toHaveProperty('token');
      expect(res).not.toHaveProperty('_private');
      expect(res).not.toHaveProperty('account_number');
      expect(res).not.toHaveProperty('resident_id');
      expect(res).not.toHaveProperty('card_number');
    });

    it('uses fallbackKey biz_no for business_number in clients', () => {
      const res = toApiObject('clients', 'c1', {
        client_name: '고객사',
        biz_no: '123-45-67890',
      });
      expect(res).not.toBeNull();
      expect(res?.business_number).toBe('123-45-67890');
    });

    it('normalizes NaN/Infinity/objects to null and preserves booleans/numbers', () => {
      const res = toApiObject('items', 'i1', {
        sku_code: 'S1',
        price: NaN,
        quantity: Infinity,
        safety_stock: 10,
        spec: { nested: 'obj' },
      });
      expect(res?.price).toBeNull();
      expect(res?.quantity).toBeNull();
      expect(res?.safety_stock).toBe(10);
      expect(res?.spec).toBeNull();
    });

    it('formats items entity with L1~abc id, list_id, and item_id', () => {
      const res = toApiObject('items', 'abc', { item_name: '품목1' }, 'L1');
      expect(res?.id).toBe('L1~abc');
      expect(res?.list_id).toBe('L1');
      expect(res?.item_id).toBe('abc');

      const resCompound = toApiObject('items', 'L1~abc', { item_name: '품목2' });
      expect(resCompound?.id).toBe('L1~abc');
      expect(resCompound?.list_id).toBe('L1');
      expect(resCompound?.item_id).toBe('abc');
    });

    it('truncates sales-orders items array at 200 and strips unallowed keys', () => {
      const rawItems = Array.from({ length: 201 }, (_, i) => ({
        item_id: `item-${i}`,
        sku_code: `SKU-${i}`,
        item_name: `품목-${i}`,
        quantity: i,
        price: 1000,
        unallowed_secret_key: 'secret',
        _internal: 'hide',
      }));

      const res = toApiObject('sales-orders', 'so1', {
        order_number: 'SO-2026',
        client_id: 'cl-1',
        items: rawItems,
      });

      expect(res?.client_id).toBe('cl-1');
      const items = res?.items as Array<Record<string, unknown>>;
      expect(items).toHaveLength(200);
      expect(res?.items_truncated).toBe(true);
      expect(items[0]).not.toHaveProperty('unallowed_secret_key');
      expect(items[0]).not.toHaveProperty('_internal');
      expect(items[0].sku_code).toBe('SKU-0');
    });

    it('filters journal-entries lines to allowed keys and supports <= 200 items', () => {
      const lines = [
        { account_code: '101', account_name: '현금', debit: 5000, credit: 0, memo: '입금', extra: 'drop' },
      ];
      const res = toApiObject('journal-entries', 'je1', {
        date: '2026-10-08',
        lines,
      });
      expect(res?.date).toBe('2026-10-08');
      const resLines = res?.lines as Array<Record<string, unknown>>;
      expect(resLines).toHaveLength(1);
      expect(res?.lines_truncated).toBeUndefined();
      expect(resLines[0]).toEqual({
        account_code: '101',
        account_name: '현금',
        debit: 5000,
        credit: 0,
        memo: '입금',
      });
    });
  });
});
