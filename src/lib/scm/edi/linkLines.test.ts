import { describe, expect, it } from 'vitest';
import { EdiItemMapEntry, EdiOrderLine, linkLines } from './linkLines';

describe('linkLines', () => {
  const sampleLines: EdiOrderLine[] = [
    { line_no: 1, partner_sku: 'PARTNER-SKU-1', qty: 10, uom: 'EA', unit_price: 15000 },
    { line_no: 2, partner_sku: 'PARTNER-SKU-2', qty: 5, uom: 'EA', unit_price: 20000 },
    { line_no: 3, partner_sku: 'PARTNER-SKU-INACTIVE', qty: 2, uom: 'EA', unit_price: 5000 },
    { line_no: 4, partner_sku: 'PARTNER-SKU-DELETED', qty: 1, uom: 'EA', unit_price: 1000 },
  ];

  const itemMapEntries: EdiItemMapEntry[] = [
    {
      partner_sku: 'PARTNER-SKU-1',
      item_id: 'item_001',
      sku_code: 'OUR-ITEM-1',
      active: true,
    },
    // PARTNER-SKU-2 has NO mapping entry
    {
      partner_sku: 'PARTNER-SKU-INACTIVE',
      item_id: 'item_003',
      sku_code: 'OUR-ITEM-3',
      active: false,
    },
    {
      partner_sku: 'PARTNER-SKU-DELETED',
      item_id: 'item_deleted',
      sku_code: 'OUR-ITEM-OLD',
      active: true,
    },
  ];

  const currentItems = new Set(['item_001', 'item_003']); // item_deleted is NOT here

  it('correctly categorizes all 4 match states: OK, UNMAPPED, INACTIVE, DELETED ITEM', () => {
    const result = linkLines(sampleLines, itemMapEntries, currentItems);

    expect(result).toHaveLength(4);

    // 1. Mapping exists, active, item exists -> OK
    expect(result[0]).toEqual({
      line_no: 1,
      partner_sku: 'PARTNER-SKU-1',
      qty: 10,
      uom: 'EA',
      unit_price: 15000,
      item_id: 'item_001',
      match: 'OK',
      sku_code: 'OUR-ITEM-1',
    });

    // 2. No mapping entry -> UNMAPPED
    expect(result[1]).toEqual({
      line_no: 2,
      partner_sku: 'PARTNER-SKU-2',
      qty: 5,
      uom: 'EA',
      unit_price: 20000,
      item_id: null,
      match: 'UNMAPPED',
      sku_code: null,
    });

    // 3. Mapping exists, active: false -> INACTIVE
    expect(result[2]).toEqual({
      line_no: 3,
      partner_sku: 'PARTNER-SKU-INACTIVE',
      qty: 2,
      uom: 'EA',
      unit_price: 5000,
      item_id: null,
      match: 'INACTIVE',
      sku_code: 'OUR-ITEM-3',
    });

    // 4. Mapping exists and active, but item deleted from catalog -> UNMAPPED
    expect(result[3]).toEqual({
      line_no: 4,
      partner_sku: 'PARTNER-SKU-DELETED',
      qty: 1,
      uom: 'EA',
      unit_price: 1000,
      item_id: null,
      match: 'UNMAPPED',
      sku_code: null,
    });
  });

  it('supports Map, Record, and Array formats for itemMap and items', () => {
    const mapObj = {
      'PARTNER-SKU-1': {
        partner_sku: 'PARTNER-SKU-1',
        item_id: 'item_001',
        sku_code: 'OUR-ITEM-1',
        active: true,
      },
    };

    const itemsRecord = { item_001: { name: 'Item 1' } };

    const result = linkLines([sampleLines[0]], mapObj, itemsRecord);
    expect(result[0].match).toBe('OK');
    expect(result[0].item_id).toBe('item_001');

    const itemsArray = [{ id: 'item_001' }];
    const result2 = linkLines([sampleLines[0]], mapObj, itemsArray);
    expect(result2[0].match).toBe('OK');
    expect(result2[0].item_id).toBe('item_001');
  });

  it('preserves extra fields on original orderLines', () => {
    const customLine = {
      line_no: 10,
      partner_sku: 'PARTNER-SKU-1',
      qty: 1,
      uom: 'EA',
      unit_price: 100,
      vendor_note: 'fragile',
    };

    const result = linkLines([customLine], itemMapEntries, currentItems);
    expect(result[0].match).toBe('OK');
    expect(result[0].vendor_note).toBe('fragile');
  });
});
