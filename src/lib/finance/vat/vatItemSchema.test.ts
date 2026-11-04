import { describe, expect, it } from 'vitest';
import {
  buildVatDocId,
  getQuarterFromDate,
  saveItemsSchema,
  saveVatItemsBodySchema,
  vatItemSchema,
  VatItem,
} from './vatItemSchema';

describe('vatItemSchema & deterministic ID', () => {
  const baseValidItem: VatItem = {
    kind: 'SALES',
    doc_type: 'TAX_INVOICE',
    approval_no: '20260401-41000000-00000001',
    issue_date: '2026-04-01',
    counterparty_biz_no: '1234567890',
    counterparty_name: '(주)코빌',
    supply: 100000,
    vat: 10000,
    source: 'EXCEL',
  };

  it('validates a complete valid tax invoice item', () => {
    const parsed = vatItemSchema.parse(baseValidItem);
    expect(parsed.kind).toBe('SALES');
    expect(parsed.supply).toBe(100000);
  });

  it('allows optional fields to be omitted', () => {
    const itemWithoutOptionals = {
      kind: 'PURCHASE',
      doc_type: 'CARD',
      issue_date: '2026-05-15',
      counterparty_name: '스타벅스',
      supply: 5000,
      vat: 500,
    };
    const parsed = vatItemSchema.parse(itemWithoutOptionals);
    expect(parsed.approval_no).toBeUndefined();
    expect(parsed.counterparty_biz_no).toBeUndefined();
    expect(parsed.source).toBe('EXCEL');
  });

  it('allows negative vat for return / cancellation', () => {
    const returnItem = { ...baseValidItem, supply: 0, vat: -10000 };
    expect(() => vatItemSchema.parse(returnItem)).not.toThrow();
  });

  it('rejects negative supply', () => {
    const invalid = { ...baseValidItem, supply: -1 };
    expect(() => vatItemSchema.parse(invalid)).toThrow();
  });

  it('rejects floating point amounts', () => {
    expect(() => vatItemSchema.parse({ ...baseValidItem, supply: 100.5 })).toThrow();
    expect(() => vatItemSchema.parse({ ...baseValidItem, vat: 10.2 })).toThrow();
  });

  it('rejects invalid date format', () => {
    expect(() => vatItemSchema.parse({ ...baseValidItem, issue_date: '2026/04/01' })).toThrow();
    expect(() => vatItemSchema.parse({ ...baseValidItem, issue_date: '2026-4-1' })).toThrow();
  });

  it('rejects non 10-digit counterparty_biz_no', () => {
    expect(() => vatItemSchema.parse({ ...baseValidItem, counterparty_biz_no: '12345' })).toThrow();
    expect(() => vatItemSchema.parse({ ...baseValidItem, counterparty_biz_no: '123-45-67890' })).toThrow();
  });

  it('rejects unknown keys due to strict mode', () => {
    const invalidWithExtra = { ...baseValidItem, unknownField: 'bad' };
    expect(() => vatItemSchema.parse(invalidWithExtra)).toThrow();
  });

  describe('saveItemsSchema & saveVatItemsBodySchema limits', () => {
    it('accepts up to 2,000 items', () => {
      const items = Array.from({ length: 2000 }, () => ({ ...baseValidItem }));
      expect(() => saveItemsSchema.parse(items)).not.toThrow();
    });

    it('rejects 2,001 items with validation error', () => {
      const items = Array.from({ length: 2001 }, () => ({ ...baseValidItem }));
      expect(() => saveItemsSchema.parse(items)).toThrow();
    });

    it('validates SAVE_ITEMS body schema strictly', () => {
      const validBody = {
        action: 'SAVE_ITEMS',
        items: [baseValidItem],
      };
      expect(() => saveVatItemsBodySchema.parse(validBody)).not.toThrow();

      const invalidAction = { ...validBody, action: 'OTHER_ACTION' };
      expect(() => saveVatItemsBodySchema.parse(invalidAction)).toThrow();

      const extraBodyKey = { ...validBody, extraProp: true };
      expect(() => saveVatItemsBodySchema.parse(extraBodyKey)).toThrow();
    });
  });

  describe('getQuarterFromDate', () => {
    it('returns correct quarter string', () => {
      expect(getQuarterFromDate('2026-01-15')).toBe('2026Q1');
      expect(getQuarterFromDate('2026-04-01')).toBe('2026Q2');
      expect(getQuarterFromDate('2026-07-20')).toBe('2026Q3');
      expect(getQuarterFromDate('2026-11-04')).toBe('2026Q4');
    });
  });

  describe('buildVatDocId', () => {
    it('uses approval_no for TAX_INVOICE and CASH_RECEIPT', () => {
      const taxInvoiceId = buildVatDocId(baseValidItem);
      expect(taxInvoiceId).toBe('20260401-41000000-00000001');

      const cashReceipt: VatItem = {
        kind: 'PURCHASE',
        doc_type: 'CASH_RECEIPT',
        approval_no: 'CR-98765432',
        issue_date: '2026-04-02',
        counterparty_name: '마트',
        supply: 20000,
        vat: 2000,
        source: 'EXCEL',
      };
      expect(buildVatDocId(cashReceipt)).toBe('CR-98765432');
    });

    it('sanitizes slashes in approval_no', () => {
      const itemWithSlash: VatItem = {
        ...baseValidItem,
        approval_no: '2026/04/01/1234',
      };
      expect(buildVatDocId(itemWithSlash)).toBe('2026_04_01_1234');
    });

    it('generates deterministic sha256 hash for CARD and respects seq within batch', () => {
      const cardItem: VatItem = {
        kind: 'PURCHASE',
        doc_type: 'CARD',
        issue_date: '2026-04-05',
        counterparty_name: '카페',
        supply: 4500,
        vat: 450,
        source: 'EXCEL',
      };

      const map1 = new Map<string, number>();
      const id1 = buildVatDocId(cardItem, map1);
      const id2 = buildVatDocId(cardItem, map1);

      expect(id1).toMatch(/^[a-f0-9]{64}$/);
      expect(id2).toMatch(/^[a-f0-9]{64}$/);
      expect(id1).not.toBe(id2); // Two identical rows in same batch get different seq

      // Re-running in a second upload reproduces identical doc IDs
      const map2 = new Map<string, number>();
      const reId1 = buildVatDocId(cardItem, map2);
      const reId2 = buildVatDocId(cardItem, map2);
      expect(reId1).toBe(id1);
      expect(reId2).toBe(id2);
    });

    it('falls back to sha256 when TAX_INVOICE has no approval_no', () => {
      const taxWithoutApproval: VatItem = {
        ...baseValidItem,
        approval_no: undefined,
      };
      const id = buildVatDocId(taxWithoutApproval);
      expect(id).toMatch(/^[a-f0-9]{64}$/);
    });
  });
});
