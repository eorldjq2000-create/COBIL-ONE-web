import { describe, expect, it } from 'vitest';
import { toVendorContracts } from './priceRuleContracts';
import { findContractPrice } from './priceMasterEngine';

const lists = [
  { id: 'pl-krw', code: 'P1', currency_code: 'KRW', status: 'ACTIVE' },
  { id: 'pl-usd', code: 'P2', currency_code: 'USD', status: 'ACTIVE' },
  { id: 'pl-draft', code: 'P3', currency_code: 'KRW', status: 'DRAFT' },
];

describe('PGR135 price-rules → 발주 계약단가', () => {
  it('거래처 지정 규칙을 계약으로 바꾸고 단가·최소수량·기간·통화를 옮긴다', () => {
    const out = toVendorContracts([
      { id: 'r-1', price_list_id: 'pl-krw', item_id: 'it-1', party_id: 'sup-1', min_quantity: '10.000000', unit_price: '1250.0000', valid_from: '2026-01-01T00:00:00.000Z', valid_to: null },
    ], lists);
    expect(out).toHaveLength(1);
    expect(out[0].vendor_id).toBe('sup-1');
    expect(out[0].item_id).toBe('it-1');
    expect(out[0].contract_unit_price).toBe(1250);
    expect(out[0].moq).toBe(10);
    expect(out[0].currency).toBe('KRW');
    expect(out[0].valid_from).toBe('2026-01-01');
    expect(out[0].valid_to).toBe('');
    expect(out[0].is_active).toBe(true);
  });

  it('공통 규칙(party_id 없음)·ACTIVE 가 아닌 단가표·모르는 단가표의 규칙은 뺀다', () => {
    const out = toVendorContracts([
      { id: 'r-2', price_list_id: 'pl-krw', item_id: 'it-1', party_id: null, min_quantity: '0', unit_price: '900', valid_from: '2026-01-01', valid_to: null },
      { id: 'r-3', price_list_id: 'pl-draft', item_id: 'it-1', party_id: 'sup-1', min_quantity: '0', unit_price: '800', valid_from: '2026-01-01', valid_to: null },
      { id: 'r-4', price_list_id: 'pl-unknown', item_id: 'it-1', party_id: 'sup-1', min_quantity: '0', unit_price: '700', valid_from: '2026-01-01', valid_to: null },
    ], lists);
    expect(out).toEqual([]);
  });

  it('비교 함수는 KRW 규칙만 고르고 USD 규칙 단가를 원화로 넣지 않는다', () => {
    const contracts = toVendorContracts([
      { id: 'r-5', price_list_id: 'pl-usd', item_id: 'it-1', party_id: 'sup-1', min_quantity: '0', unit_price: '3', valid_from: '2026-01-01', valid_to: null },
      { id: 'r-6', price_list_id: 'pl-krw', item_id: 'it-1', party_id: 'sup-1', min_quantity: '0', unit_price: '4100', valid_from: '2026-01-01', valid_to: null },
    ], lists);
    const best = findContractPrice(contracts, 'sup-1', 'it-1', '2026-11-20');
    expect(best?.contract_unit_price).toBe(4100);
    expect(findContractPrice(contracts, 'sup-2', 'it-1', '2026-11-20')).toBeNull();
  });

  it('DB 날짜가 ISO 시각 문자열로 와도 계약 시작일·종료일 당일은 유효하다', () => {
    const contracts = toVendorContracts([
      { id: 'r-7', price_list_id: 'pl-krw', item_id: 'it-1', party_id: 'sup-1', min_quantity: '0', unit_price: '5000', valid_from: '2026-11-20T00:00:00.000Z', valid_to: '2026-11-30T00:00:00.000Z' },
    ], lists);
    expect(findContractPrice(contracts, 'sup-1', 'it-1', '2026-11-20')?.contract_unit_price).toBe(5000);
    expect(findContractPrice(contracts, 'sup-1', 'it-1', '2026-11-30')?.contract_unit_price).toBe(5000);
    expect(findContractPrice(contracts, 'sup-1', 'it-1', '2026-12-01')).toBeNull();
  });
});
