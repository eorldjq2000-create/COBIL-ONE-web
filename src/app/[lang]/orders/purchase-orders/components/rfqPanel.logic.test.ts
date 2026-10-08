import { describe, it, expect } from 'vitest';
import {
  buildRfqCompareViewModel,
  checkNeedsReason,
  canAwardVendor,
  validateAwardReason,
} from './rfqPanel.logic';
import { compareQuotes } from '@/lib/purchase/rfqCompare';
import { kstDateStringAfterDays } from '@/lib/kst';

describe('rfqPanel.logic', () => {
  const futureDate = kstDateStringAfterDays(5);
  const items = [
    { item_id: 'IT_A', item_name: '품목 A', quantity: 2 },
    { item_id: 'IT_B', item_name: '품목 B', quantity: 3 },
  ];
  const vendors = [
    { vendor_id: 'V_1', vendor_name: '벤더 1' },
    { vendor_id: 'V_2', vendor_name: '벤더 2' },
  ];

  it('견적 0건 비교표 모델', () => {
    const comp = compareQuotes(items, []);
    const vm = buildRfqCompareViewModel(items, vendors, comp);
    expect(vm.hasQuotes).toBe(false);
    expect(vm.lowestVendorId).toBeNull();
    expect(vm.rows).toHaveLength(2);
    expect(vm.vendorSummaries[0].complete).toBe(false);
  });

  it('벤더 1곳만 입력 및 미완료 벤더', () => {
    const quotes = [
      { vendor_id: 'V_1', lines: [{ item_id: 'IT_A', unit_price: 1000 }, { item_id: 'IT_B', unit_price: 2000 }] },
      { vendor_id: 'V_2', lines: [{ item_id: 'IT_A', unit_price: 900 }] },
    ];
    const comp = compareQuotes(items, quotes);
    const vm = buildRfqCompareViewModel(items, vendors, comp);
    expect(vm.lowestVendorId).toBe('V_1');
    const s1 = vm.vendorSummaries.find((v) => v.vendor_id === 'V_1')!;
    const s2 = vm.vendorSummaries.find((v) => v.vendor_id === 'V_2')!;
    expect(s1.complete).toBe(true);
    expect(s2.complete).toBe(false);
    expect(checkNeedsReason('V_1', comp)).toBe(false);
    expect(canAwardVendor({ rfqStatus: 'OPEN', selectedVendorId: 'V_1', vendorSummary: s1, needsReason: false, expectedDate: futureDate })).toBe(true);
    expect(canAwardVendor({ rfqStatus: 'OPEN', selectedVendorId: 'V_2', vendorSummary: s2, needsReason: true, reason: '사유12345', expectedDate: futureDate })).toBe(false);
  });

  it('동률(Tie) 시 사전순 선정 및 타 벤더 사유 필요', () => {
    const quotes = [
      { vendor_id: 'V_2', lines: [{ item_id: 'IT_A', unit_price: 1000 }, { item_id: 'IT_B', unit_price: 1000 }] },
      { vendor_id: 'V_1', lines: [{ item_id: 'IT_A', unit_price: 1000 }, { item_id: 'IT_B', unit_price: 1000 }] },
    ];
    const comp = compareQuotes(items, quotes);
    expect(comp.lowestVendorId).toBe('V_1');
    expect(checkNeedsReason('V_1', comp)).toBe(false);
    expect(checkNeedsReason('V_2', comp)).toBe(true);
  });

  it('낙찰 사유 검증 및 상태/날짜 검증 (canAwardVendor)', () => {
    const quotes = [
      { vendor_id: 'V_1', lines: [{ item_id: 'IT_A', unit_price: 500 }, { item_id: 'IT_B', unit_price: 500 }] },
      { vendor_id: 'V_2', lines: [{ item_id: 'IT_A', unit_price: 1000 }, { item_id: 'IT_B', unit_price: 1000 }] },
    ];
    const comp = compareQuotes(items, quotes);
    const vm = buildRfqCompareViewModel(items, vendors, comp);
    const s2 = vm.vendorSummaries.find((v) => v.vendor_id === 'V_2')!;
    const s1 = vm.vendorSummaries.find((v) => v.vendor_id === 'V_1')!;

    // 사유 부족 (4자)
    expect(canAwardVendor({ rfqStatus: 'OPEN', selectedVendorId: 'V_2', vendorSummary: s2, needsReason: true, reason: '사유부족', expectedDate: futureDate })).toBe(false);
    // 사유 충족 (5자 이상)
    expect(canAwardVendor({ rfqStatus: 'OPEN', selectedVendorId: 'V_2', vendorSummary: s2, needsReason: true, reason: '긴급 납기 가능', expectedDate: futureDate })).toBe(true);
    // 과거 날짜
    expect(canAwardVendor({ rfqStatus: 'OPEN', selectedVendorId: 'V_1', vendorSummary: s1, needsReason: false, expectedDate: '2020-01-01' })).toBe(false);
    // RFQ 상태 미오픈
    expect(canAwardVendor({ rfqStatus: 'AWARDED', selectedVendorId: 'V_1', vendorSummary: s1, needsReason: false, expectedDate: futureDate })).toBe(false);
  });

  it('사유 유효성 검사 (validateAwardReason)', () => {
    expect(validateAwardReason(null)).toBe(false);
    expect(validateAwardReason('  1234  ')).toBe(false);
    expect(validateAwardReason('12345')).toBe(true);
    expect(validateAwardReason('신속한 납품 지원')).toBe(true);
  });
});
