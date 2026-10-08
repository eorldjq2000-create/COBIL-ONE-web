import { describe, expect, it } from 'vitest';
import { findContractPrice } from './priceMasterEngine';
import { VendorItemPriceContract } from '@/types/priceMaster';

describe('findContractPrice', () => {
  const baseContract: VendorItemPriceContract = {
    id: 'c-1',
    item_id: 'ITEM-1',
    item_name: '테스트 품목',
    vendor_id: 'V-100',
    vendor_name: '거래처 A',
    contract_unit_price: 1500,
    currency: 'KRW',
    moq: 1,
    lead_time_days: 3,
    valid_from: '2026-01-01',
    valid_to: '2026-12-31',
    is_active: true,
  };

  it('일치: 거래처, 품목, 유효기간, 활성상태, KRW 일치 시 계약 반환', () => {
    const result = findContractPrice([baseContract], 'V-100', 'ITEM-1', '2026-06-01');
    expect(result).toEqual(baseContract);
  });

  it('다른 거래처 무시: vendor_id 다르면 null', () => {
    const result = findContractPrice([baseContract], 'V-OTHER', 'ITEM-1', '2026-06-01');
    expect(result).toBeNull();
  });

  it('다른 품목 무시: item_id 다르면 null', () => {
    const result = findContractPrice([baseContract], 'V-100', 'ITEM-OTHER', '2026-06-01');
    expect(result).toBeNull();
  });

  it('기간 전·후 무시: valid_from 이전 또는 valid_to 이후는 null', () => {
    const beforeResult = findContractPrice([baseContract], 'V-100', 'ITEM-1', '2025-12-31');
    expect(beforeResult).toBeNull();

    const afterResult = findContractPrice([baseContract], 'V-100', 'ITEM-1', '2027-01-01');
    expect(afterResult).toBeNull();
  });

  it('valid_to null 유효: 만료일 없는 계약은 기간 경과 없이 유효', () => {
    const openEndedContract: VendorItemPriceContract = {
      ...baseContract,
      valid_to: null as any,
    };
    const result = findContractPrice([openEndedContract], 'V-100', 'ITEM-1', '2028-10-09');
    expect(result).toEqual(openEndedContract);
  });

  it('is_active false 무시: 비활성 계약은 null', () => {
    const inactiveContract: VendorItemPriceContract = {
      ...baseContract,
      is_active: false,
    };
    const result = findContractPrice([inactiveContract], 'V-100', 'ITEM-1', '2026-06-01');
    expect(result).toBeNull();
  });

  it('USD 무시: 외화 계약은 무시되어 null', () => {
    const usdContract: VendorItemPriceContract = {
      ...baseContract,
      currency: 'USD',
    };
    const result = findContractPrice([usdContract], 'V-100', 'ITEM-1', '2026-06-01');
    expect(result).toBeNull();
  });

  it('currency 없음 = KRW: currency 누락 시 KRW로 취급하여 반환', () => {
    const noCurrencyContract = {
      ...baseContract,
      currency: undefined as any,
    };
    const result = findContractPrice([noCurrencyContract], 'V-100', 'ITEM-1', '2026-06-01');
    expect(result).toEqual(noCurrencyContract);
  });

  it('두 계약 중 낮은 값: 유효 계약 2건 중 단가가 더 낮은 계약 반환', () => {
    const contractHigh: VendorItemPriceContract = {
      ...baseContract,
      id: 'c-high',
      contract_unit_price: 2000,
    };
    const contractLow: VendorItemPriceContract = {
      ...baseContract,
      id: 'c-low',
      contract_unit_price: 1200,
    };
    const result = findContractPrice([contractHigh, contractLow], 'V-100', 'ITEM-1', '2026-06-01');
    expect(result).toEqual(contractLow);
    expect(result?.contract_unit_price).toBe(1200);
  });

  it('빈 배열 null: 계약 목록이 비어 있으면 null', () => {
    const result = findContractPrice([], 'V-100', 'ITEM-1', '2026-06-01');
    expect(result).toBeNull();
  });
});
