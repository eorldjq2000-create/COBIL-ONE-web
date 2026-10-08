import { describe, it, expect } from 'vitest';
import {
  CreatePurchaseRequestInputSchema,
  isValidStrictDateString,
} from './purchaseRequest.schema';
import {
  CreateRfqInputSchema,
  validateQuoteLines,
  QuoteLineSchema,
} from './rfq.schema';

describe('purchaseRequest.schema - 변형 입력 검증', () => {
  const validBasePr = {
    title: '신규 자재 구매 요청',
    needed_by: '2099-12-31',
    items: [{ item_id: 'ITEM-01', quantity: 10, est_price: 5000 }],
  };

  it('품목 0개 및 51개 거절', () => {
    const zeroItems = { ...validBasePr, items: [] };
    expect(CreatePurchaseRequestInputSchema.safeParse(zeroItems).success).toBe(false);

    const fiftyOneItems = {
      ...validBasePr,
      items: Array.from({ length: 51 }, (_, i) => ({
        item_id: `ITEM-${i + 1}`,
        quantity: 1,
      })),
    };
    expect(CreatePurchaseRequestInputSchema.safeParse(fiftyOneItems).success).toBe(false);
  });

  it('중복 item_id (공백 차이 포함 A 및 A) 거절', () => {
    const duplicateIds = {
      ...validBasePr,
      items: [
        { item_id: 'ITEM-X', quantity: 1 },
        { item_id: ' ITEM-X ', quantity: 2 },
      ],
    };
    const res = CreatePurchaseRequestInputSchema.safeParse(duplicateIds);
    expect(res.success).toBe(false);
  });

  it('quantity 0, 1.5, 3(문자열), 음수 거절', () => {
    for (const invalidQty of [0, 1.5, '3', -5]) {
      const payload = {
        ...validBasePr,
        items: [{ item_id: 'ITEM-01', quantity: invalidQty as unknown as number }],
      };
      expect(CreatePurchaseRequestInputSchema.safeParse(payload).success).toBe(false);
    }
  });

  it('est_price 음수, 소수 거절', () => {
    for (const invalidPrice of [-100, 100.5]) {
      const payload = {
        ...validBasePr,
        items: [{ item_id: 'ITEM-01', quantity: 1, est_price: invalidPrice }],
      };
      expect(CreatePurchaseRequestInputSchema.safeParse(payload).success).toBe(false);
    }
  });

  it('needed_by 과거 날짜 및 2026-02-30 거절', () => {
    expect(isValidStrictDateString('2026-02-30')).toBe(false);

    const invalidDatePr = { ...validBasePr, needed_by: '2026-02-30' };
    expect(CreatePurchaseRequestInputSchema.safeParse(invalidDatePr).success).toBe(false);

    const pastDatePr = { ...validBasePr, needed_by: '2020-01-01' };
    expect(CreatePurchaseRequestInputSchema.safeParse(pastDatePr).success).toBe(false);
  });
});

describe('rfq.schema - 변형 입력 검증', () => {
  const validBaseRfq = {
    pr_id: 'pr-001',
    due_date: '2099-12-31',
    vendors: [
      { vendor_id: 'V-01', vendor_name: '업체1' },
      { vendor_id: 'V-02', vendor_name: '업체2' },
    ],
  };

  it('거래처 1곳, 11곳, 중복 거래처 거절', () => {
    const oneVendor = {
      ...validBaseRfq,
      vendors: [{ vendor_id: 'V-01' }],
    };
    expect(CreateRfqInputSchema.safeParse(oneVendor).success).toBe(false);

    const elevenVendors = {
      ...validBaseRfq,
      vendors: Array.from({ length: 11 }, (_, i) => ({ vendor_id: `V-${i + 1}` })),
    };
    expect(CreateRfqInputSchema.safeParse(elevenVendors).success).toBe(false);

    const duplicateVendors = {
      ...validBaseRfq,
      vendors: [{ vendor_id: 'V-01' }, { vendor_id: ' V-01 ' }],
    };
    expect(CreateRfqInputSchema.safeParse(duplicateVendors).success).toBe(false);
  });

  it('견적 단가 0, 음수, 소수, 1e21 거절', () => {
    for (const invalidPrice of [0, -100, 1500.5, 1e21]) {
      const res = QuoteLineSchema.safeParse({
        item_id: 'ITEM-01',
        unit_price: invalidPrice,
      });
      expect(res.success).toBe(false);
    }
  });

  it('견적 품목 일치 검증: 일부 누락, 모르는 품목 거절', () => {
    const rfqItems = [{ item_id: 'ITEM-A' }, { item_id: 'ITEM-B' }];

    // 모르는 품목
    const unknownItemRes = validateQuoteLines(rfqItems, [
      { item_id: 'ITEM-A', unit_price: 1000 },
      { item_id: 'ITEM-UNKNOWN', unit_price: 2000 },
    ]);
    expect(unknownItemRes.success).toBe(false);

    // 일부 품목 누락 (strict 1:1)
    const missingItemRes = validateQuoteLines(
      rfqItems,
      [{ item_id: 'ITEM-A', unit_price: 1000 }],
      { strictOneToOne: true }
    );
    expect(missingItemRes.success).toBe(false);

    // 정상 1:1
    const validRes = validateQuoteLines(rfqItems, [
      { item_id: 'ITEM-A', unit_price: 1000 },
      { item_id: 'ITEM-B', unit_price: 2000 },
    ]);
    expect(validRes.success).toBe(true);
  });
});
