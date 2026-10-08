import { describe, it, expect } from 'vitest';
import {
  compareQuotes,
  requiresReason,
  validateAwardReason,
} from './rfqCompare';

describe('rfqCompare - compareQuotes', () => {
  const rfqItems = [
    { item_id: 'ITEM-A', quantity: 2 },
    { item_id: 'ITEM-B', quantity: 3 },
  ];

  it('기본 비교표 계산 및 품목별 최저가/완료 여부 확인', () => {
    const quotes = [
      {
        vendor_id: 'V-01',
        lines: [
          { item_id: 'ITEM-A', unit_price: 1000 },
          { item_id: 'ITEM-B', unit_price: 2000 },
        ],
      },
      {
        vendor_id: 'V-02',
        lines: [
          { item_id: 'ITEM-A', unit_price: 1200 },
          { item_id: 'ITEM-B', unit_price: 1800 },
        ],
      },
    ];

    const result = compareQuotes(rfqItems, quotes);
    expect(result.rfqItemCount).toBe(2);

    const itemA = result.items.find((i) => i.item_id === 'ITEM-A');
    expect(itemA?.lowestUnitPrice).toBe(1000);
    expect(itemA?.lowestVendorIds).toEqual(['V-01']);

    const itemB = result.items.find((i) => i.item_id === 'ITEM-B');
    expect(itemB?.lowestUnitPrice).toBe(1800);
    expect(itemB?.lowestVendorIds).toEqual(['V-02']);

    // V-01: (1000*2) + (2000*3) = 8000
    // V-02: (1200*2) + (1800*3) = 7800
    expect(result.lowestVendorId).toBe('V-02');
  });

  it('동률 합계 시 vendor_id 사전순 선정', () => {
    const quotes = [
      {
        vendor_id: 'V-B',
        lines: [
          { item_id: 'ITEM-A', unit_price: 1000 },
          { item_id: 'ITEM-B', unit_price: 1000 },
        ],
      },
      {
        vendor_id: 'V-A',
        lines: [
          { item_id: 'ITEM-A', unit_price: 1000 },
          { item_id: 'ITEM-B', unit_price: 1000 },
        ],
      },
    ];

    const result = compareQuotes(rfqItems, quotes);
    expect(result.lowestVendorId).toBe('V-A');
  });

  it('전 벤더 미완료 시 lowestVendorId는 null', () => {
    const quotes = [
      {
        vendor_id: 'V-01',
        lines: [{ item_id: 'ITEM-A', unit_price: 500 }],
      },
      {
        vendor_id: 'V-02',
        lines: [{ item_id: 'ITEM-B', unit_price: 500 }],
      },
    ];

    const result = compareQuotes(rfqItems, quotes);
    expect(result.vendors.every((v) => !v.complete)).toBe(true);
    expect(result.lowestVendorId).toBeNull();
  });

  it('최저가가 미완료 벤더인 경우 complete 벤더만 lowestVendorId로 선정', () => {
    const quotes = [
      {
        vendor_id: 'V-INCOMPLETE',
        lines: [{ item_id: 'ITEM-A', unit_price: 100 }], // total 200, but incomplete
      },
      {
        vendor_id: 'V-COMPLETE',
        lines: [
          { item_id: 'ITEM-A', unit_price: 1000 },
          { item_id: 'ITEM-B', unit_price: 1000 },
        ], // total 5000, complete
      },
    ];

    const result = compareQuotes(rfqItems, quotes);
    const incompleteVendor = result.vendors.find((v) => v.vendor_id === 'V-INCOMPLETE');
    expect(incompleteVendor?.complete).toBe(false);
    expect(result.lowestVendorId).toBe('V-COMPLETE');
  });
});

describe('rfqCompare - requiresReason and validateAwardReason', () => {
  const mockResult = {
    rfqItemCount: 1,
    items: [],
    vendors: [],
    lowestVendorId: 'V-BEST',
  };

  it('최저가 벤더 낙찰 시 사유 불필요', () => {
    expect(requiresReason('V-BEST', mockResult)).toBe(false);
  });

  it('최저가가 아닌 벤더 낙찰 시 사유 필수', () => {
    expect(requiresReason('V-OTHER', mockResult)).toBe(true);
  });

  it('lowestVendorId가 null일 때 사유 필수', () => {
    expect(requiresReason('V-ANY', { ...mockResult, lowestVendorId: null })).toBe(true);
  });

  it('사유 5자 이상 필수 검증', () => {
    expect(validateAwardReason('')).toBe(false);
    expect(validateAwardReason('사유')).toBe(false);
    expect(validateAwardReason('네 글자')).toBe(false);
    expect(validateAwardReason('다섯 글자임')).toBe(true);
    expect(validateAwardReason('납기 단축을 위한 선택')).toBe(true);
  });
});
