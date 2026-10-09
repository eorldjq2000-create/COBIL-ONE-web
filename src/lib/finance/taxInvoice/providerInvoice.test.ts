import { describe, it, expect } from 'vitest';
import { toProviderInvoice } from './providerInvoice';
import { PartySnapshot } from './schema';

describe('taxInvoice/providerInvoice (시험 4: D27 금액 검증 및 팝빌 변환)', () => {
  const supplier: PartySnapshot = {
    corp_num: '1234567890',
    corp_name: '(주)공급자',
    ceo_name: '김공급',
    addr: '서울시 중구 세종대로 1',
  };

  const buyer: PartySnapshot = {
    corp_num: '9876543210',
    corp_name: '(주)공급받는자',
    ceo_name: '이수급',
    addr: '서울시 강남구 테헤란로 2',
  };

  it('기본 정상 변환: 금액 문자열화, 작성일 YYYYMMDD, 세액 vatOf 내림', () => {
    const doc = {
      write_date: '2026-10-10',
      items: [
        { name: '품목1', qty: 2, unit_price: 5000, supply: 10000, tax: 1000 },
      ],
      supply_amount: 10000,
      tax_amount: 1000,
    };
    const res = toProviderInvoice(doc, supplier, buyer);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    expect(res.invoice.writeDate).toBe('20261010');
    expect(res.invoice.supplyCostTotal).toBe('10000');
    expect(res.invoice.taxTotal).toBe('1000');
    expect(res.invoice.totalAmount).toBe('11000');
    expect(res.invoice.itemList[0].qty).toBe('2');
    expect(res.invoice.itemList[0].unitCost).toBe('5000');
    expect(res.invoice.itemList[0].supplyCost).toBe('10000');
    expect(res.invoice.itemList[0].tax).toBe('1000');
  });

  it('세액 1원 단위 내림 변형 (10원, 11원, 19원, 99원 공급가)', () => {
    // 10원 -> 1원, 11원 -> 1원, 19원 -> 1원, 99원 -> 9원
    const doc = {
      write_date: '2026-10-10',
      items: [
        { name: 'A', qty: 1, unit_price: 10, supply: 10, tax: 1 },
        { name: 'B', qty: 1, unit_price: 11, supply: 11, tax: 1 },
        { name: 'C', qty: 1, unit_price: 19, supply: 19, tax: 1 },
        { name: 'D', qty: 1, unit_price: 99, supply: 99, tax: 9 },
      ],
      supply_amount: 139,
      tax_amount: 12,
    };
    const res = toProviderInvoice(doc, supplier, buyer);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.invoice.supplyCostTotal).toBe('139');
    expect(res.invoice.taxTotal).toBe('12');
  });

  it('합계 세액 = 줄 세액의 합 (줄 3개 × 5원: 줄별 0원, 합계 세액 0원)', () => {
    // 5원의 10% 내림은 0원. 3줄 합 = 0원. (만약 15원에 직접 vatOf를 취하면 1원이 됨)
    const doc = {
      write_date: '2026-10-10',
      items: [
        { name: 'A', qty: 1, unit_price: 5, supply: 5, tax: 0 },
        { name: 'B', qty: 1, unit_price: 5, supply: 5, tax: 0 },
        { name: 'C', qty: 1, unit_price: 5, supply: 5, tax: 0 },
      ],
      supply_amount: 15,
      tax_amount: 0,
    };
    const res = toProviderInvoice(doc, supplier, buyer);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.invoice.supplyCostTotal).toBe('15');
    expect(res.invoice.taxTotal).toBe('0');
    expect(res.invoice.totalAmount).toBe('15');
  });

  it('0줄 거부 (ITEM_COUNT_ZERO)', () => {
    const res = toProviderInvoice({ write_date: '2026-10-10', items: [] }, supplier, buyer);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.code).toBe('ITEM_COUNT_ZERO');
  });

  it('99줄 통과, 100줄 거부 (ITEM_COUNT_EXCEEDED)', () => {
    const items99 = Array.from({ length: 99 }, (_, i) => ({
      name: `품목${i}`,
      qty: 1,
      unit_price: 100,
      supply: 100,
      tax: 10,
    }));
    const res99 = toProviderInvoice(
      { write_date: '2026-10-10', items: items99, supply_amount: 9900, tax_amount: 990 },
      supplier,
      buyer
    );
    expect(res99.ok).toBe(true);

    const items100 = Array.from({ length: 100 }, (_, i) => ({
      name: `품목${i}`,
      qty: 1,
      unit_price: 100,
      supply: 100,
      tax: 10,
    }));
    const res100 = toProviderInvoice(
      { write_date: '2026-10-10', items: items100, supply_amount: 10000, tax_amount: 1000 },
      supplier,
      buyer
    );
    expect(res100.ok).toBe(false);
    if (res100.ok) return;
    expect(res100.code).toBe('ITEM_COUNT_EXCEEDED');
  });

  it('금액 변형 거부: 0, 음수, 소수, NaN, Infinity, 수량×단가 불일치', () => {
    const base = { write_date: '2026-10-10' };

    // 수량 0
    expect(toProviderInvoice({ ...base, items: [{ name: 'A', qty: 0, unit_price: 1000, supply: 0, tax: 0 }] }, supplier, buyer).ok).toBe(false);
    // 단가 0
    expect(toProviderInvoice({ ...base, items: [{ name: 'A', qty: 1, unit_price: 0, supply: 0, tax: 0 }] }, supplier, buyer).ok).toBe(false);
    // 일반 발행에서 음수
    expect(toProviderInvoice({ ...base, items: [{ name: 'A', qty: -1, unit_price: 1000, supply: -1000, tax: -100 }] }, supplier, buyer).ok).toBe(false);
    // 소수
    expect(toProviderInvoice({ ...base, items: [{ name: 'A', qty: 1.5, unit_price: 1000, supply: 1500, tax: 150 }] }, supplier, buyer).ok).toBe(false);
    // NaN
    expect(toProviderInvoice({ ...base, items: [{ name: 'A', qty: NaN, unit_price: 1000, supply: 1000, tax: 100 }] }, supplier, buyer).ok).toBe(false);
    // Infinity
    expect(toProviderInvoice({ ...base, items: [{ name: 'A', qty: Infinity, unit_price: 1000, supply: 1000, tax: 100 }] }, supplier, buyer).ok).toBe(false);
    // 수량 × 단가 != 줄 공급가
    expect(toProviderInvoice({ ...base, items: [{ name: 'A', qty: 2, unit_price: 1000, supply: 3000, tax: 300 }] }, supplier, buyer).ok).toBe(false);
  });

  it('지수 표기 등 비정수 타입 거부', () => {
    const invalidDoc = {
      write_date: '2026-10-10',
      items: [
        { name: 'A', qty: '1e3' as unknown as number, unit_price: 1000, supply: 1000000, tax: 100000 },
      ],
    };
    expect(toProviderInvoice(invalidDoc, supplier, buyer).ok).toBe(false);
  });

  it('면세(TAX_FREE) 요청 거부 (TAX_TYPE_NOT_SUPPORTED)', () => {
    const doc = {
      write_date: '2026-10-10',
      tax_type: 'TAX_FREE' as const,
      items: [{ name: '농산물', qty: 1, unit_price: 10000, supply: 10000, tax: 0 }],
    };
    const res = toProviderInvoice(doc, supplier, buyer);
    expect(res.ok).toBe(false);
    if (res.ok) return;
    expect(res.code).toBe('TAX_TYPE_NOT_SUPPORTED');
  });

  it('합계 불일치 거부 (TOTAL_AMOUNT_MISMATCH, TOTAL_TAX_MISMATCH)', () => {
    const doc = {
      write_date: '2026-10-10',
      items: [{ name: 'A', qty: 1, unit_price: 1000, supply: 1000, tax: 100 }],
      supply_amount: 2000, // 불일치
      tax_amount: 100,
    };
    expect(toProviderInvoice(doc, supplier, buyer).ok).toBe(false);
  });
});
