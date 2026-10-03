import { describe, expect, it } from 'vitest';
import { calculateReturnAmounts } from './returnAmounts';

describe('calculateReturnAmounts - Sales return amounts & cumulative VAT differential', () => {
  it('단일 품목 3회 분할 반품 시 3회 반품 금액의 합이 원장 금액과 1원 단위까지 일치해야 한다', () => {
    // 단가 3,333원, 10개 출하
    // 원장: 공급가 33,330원, VAT floor(33,330 * 0.1) = 3,333원
    const originalLedger = {
      supply_amount: 33330,
      vat: 3333,
    };

    // 1차 반품: 3개
    const r1 = calculateReturnAmounts({
      originalLedger,
      prevReturnedSupply: 0,
      prevReturnedVat: 0,
      returnItems: [
        {
          item_id: 'ITEM-1',
          unit_price: 3333,
          total_qty: 10,
          prev_returned_qty: 0,
          return_qty: 3,
        },
      ],
    });
    // 3 * 3333 = 9999, floor(9999 * 0.1) = 999
    expect(r1.supply_amount).toBe(9999);
    expect(r1.vat).toBe(999);
    expect(r1.is_full_return).toBe(false);

    // 2차 반품: 3개
    const r2 = calculateReturnAmounts({
      originalLedger,
      prevReturnedSupply: r1.supply_amount,
      prevReturnedVat: r1.vat,
      returnItems: [
        {
          item_id: 'ITEM-1',
          unit_price: 3333,
          total_qty: 10,
          prev_returned_qty: 3,
          return_qty: 3,
        },
      ],
    });
    // 3 * 3333 = 9999
    // cumulativeVat for 6 items: floor(6 * 3333 * 0.1) = floor(19998 * 0.1) = 1999
    // prevVat for 3 items: 999
    // diffVat = 1999 - 999 = 1000
    expect(r2.supply_amount).toBe(9999);
    expect(r2.vat).toBe(1000);
    expect(r2.is_full_return).toBe(false);

    // 3차 반품: 4개 (전량 반품 완료)
    const r3 = calculateReturnAmounts({
      originalLedger,
      prevReturnedSupply: r1.supply_amount + r2.supply_amount,
      prevReturnedVat: r1.vat + r2.vat,
      returnItems: [
        {
          item_id: 'ITEM-1',
          unit_price: 3333,
          total_qty: 10,
          prev_returned_qty: 6,
          return_qty: 4,
        },
      ],
    });
    expect(r3.is_full_return).toBe(true);

    const totalReturnedSupply = r1.supply_amount + r2.supply_amount + r3.supply_amount;
    const totalReturnedVat = r1.vat + r2.vat + r3.vat;
    const totalReturnedAmount = r1.total_amount + r2.total_amount + r3.total_amount;

    expect(totalReturnedSupply).toBe(originalLedger.supply_amount);
    expect(totalReturnedVat).toBe(originalLedger.vat);
    expect(totalReturnedAmount).toBe(originalLedger.supply_amount + originalLedger.vat);
  });

  it('다품목 출하 시 한 품목만 전량 반품되어도 해당 품목의 VAT 누적 차분이 정확히 계산되어야 한다', () => {
    const originalLedger = {
      supply_amount: 15000,
      vat: 1500,
    };
    const allShipmentItems = [
      { item_id: 'ITEM-A', qty: 5, returned_qty: 0 },
      { item_id: 'ITEM-B', qty: 10, returned_qty: 0 },
    ];

    // ITEM-A 5개 전량 반품 (출하 전체는 아직 미반품)
    const r = calculateReturnAmounts({
      originalLedger,
      prevReturnedSupply: 0,
      prevReturnedVat: 0,
      returnItems: [
        {
          item_id: 'ITEM-A',
          unit_price: 1000,
          total_qty: 5,
          prev_returned_qty: 0,
          return_qty: 5,
        },
      ],
      allShipmentItems,
    });

    expect(r.is_full_return).toBe(false);
    expect(r.supply_amount).toBe(5000);
    expect(r.vat).toBe(500);
  });

  it('단가 0원 출하 건은 금액과 VAT가 0이어야 한다', () => {
    const originalLedger = {
      supply_amount: 0,
      vat: 0,
    };

    const r = calculateReturnAmounts({
      originalLedger,
      prevReturnedSupply: 0,
      prevReturnedVat: 0,
      returnItems: [
        {
          item_id: 'ITEM-SAMPLE',
          unit_price: 0,
          total_qty: 10,
          prev_returned_qty: 0,
          return_qty: 5,
        },
      ],
    });

    expect(r.supply_amount).toBe(0);
    expect(r.vat).toBe(0);
    expect(r.total_amount).toBe(0);
  });
});
