import { describe, expect, it } from 'vitest';
import {
  validateContractForm,
  contractStatus,
  PriceContractFormState,
} from './priceContract.logic';

describe('priceContract.logic: validateContractForm', () => {
  const baseValidForm: PriceContractFormState = {
    item_id: 'ITEM-1',
    vendor_id: 'VEND-1',
    contract_unit_price: 1500,
    currency: 'KRW',
    moq: 10,
    lead_time_days: 5,
    valid_from: '2026-10-01',
    valid_to: '2026-12-31',
  };

  it('정상 입력 시 오류 목록 빈 배열 반환', () => {
    expect(validateContractForm(baseValidForm)).toEqual([]);
  });

  it('생략 가능한 필드(moq, lead_time, dates) 생략 시 정상 통과', () => {
    const minimalForm: PriceContractFormState = {
      item_id: 'ITEM-1',
      vendor_id: 'VEND-1',
      contract_unit_price: 100,
    };
    expect(validateContractForm(minimalForm)).toEqual([]);
  });

  it('item_id 빈 문자열 또는 공백 검출', () => {
    expect(validateContractForm({ ...baseValidForm, item_id: '' })).toContain('EMPTY_ITEM_ID');
    expect(validateContractForm({ ...baseValidForm, item_id: '   ' })).toContain('EMPTY_ITEM_ID');
  });

  it('vendor_id 빈 문자열 검출', () => {
    expect(validateContractForm({ ...baseValidForm, vendor_id: '' })).toContain('EMPTY_VENDOR_ID');
  });

  it('단가 0, 음수, NaN, 비숫자 문자열 검출', () => {
    expect(validateContractForm({ ...baseValidForm, contract_unit_price: 0 })).toContain('INVALID_UNIT_PRICE');
    expect(validateContractForm({ ...baseValidForm, contract_unit_price: -10 })).toContain('INVALID_UNIT_PRICE');
    expect(validateContractForm({ ...baseValidForm, contract_unit_price: 'abc' })).toContain('INVALID_UNIT_PRICE');
    expect(validateContractForm({ ...baseValidForm, contract_unit_price: '' })).toContain('INVALID_UNIT_PRICE');
  });

  it('moq 0, 음수, 소수(1.5) 검출', () => {
    expect(validateContractForm({ ...baseValidForm, moq: 0 })).toContain('INVALID_MOQ');
    expect(validateContractForm({ ...baseValidForm, moq: -5 })).toContain('INVALID_MOQ');
    expect(validateContractForm({ ...baseValidForm, moq: 1.5 })).toContain('INVALID_MOQ');
  });

  it('리드타임 음수, 365 초과, 소수 검출', () => {
    expect(validateContractForm({ ...baseValidForm, lead_time_days: -1 })).toContain('INVALID_LEAD_TIME');
    expect(validateContractForm({ ...baseValidForm, lead_time_days: 366 })).toContain('INVALID_LEAD_TIME');
    expect(validateContractForm({ ...baseValidForm, lead_time_days: 2.5 })).toContain('INVALID_LEAD_TIME');
    expect(validateContractForm({ ...baseValidForm, lead_time_days: 0 })).toEqual([]);
    expect(validateContractForm({ ...baseValidForm, lead_time_days: 365 })).toEqual([]);
  });

  it('날짜 형식(YYYY-MM-DD) 및 기간 역전(valid_to < valid_from) 검출', () => {
    expect(validateContractForm({ ...baseValidForm, valid_from: '2026/10/01' })).toContain('INVALID_VALID_FROM');
    expect(validateContractForm({ ...baseValidForm, valid_to: '2026-1-1' })).toContain('INVALID_VALID_TO');
    expect(validateContractForm({
      ...baseValidForm,
      valid_from: '2026-10-15',
      valid_to: '2026-10-10',
    })).toContain('INVALID_DATE_RANGE');
  });

  it('지원하지 않는 통화 검출', () => {
    expect(validateContractForm({ ...baseValidForm, currency: 'XYZ' })).toContain('INVALID_CURRENCY');
    expect(validateContractForm({ ...baseValidForm, currency: 'USD' })).toEqual([]);
    expect(validateContractForm({ ...baseValidForm, currency: 'EUR' })).toEqual([]);
  });
});

describe('priceContract.logic: contractStatus 4종', () => {
  const today = '2026-10-08';

  it('1. INACTIVE: is_active가 false인 경우 항상 비활성', () => {
    expect(contractStatus({ is_active: false, valid_from: '2026-10-01', valid_to: '2026-12-31' }, today)).toBe('INACTIVE');
  });

  it('2. EXPIRED: 종료일이 오늘 이전인 경우 만료', () => {
    expect(contractStatus({ is_active: true, valid_from: '2026-01-01', valid_to: '2026-10-07' }, today)).toBe('EXPIRED');
  });

  it('3. SCHEDULED: 시작일이 오늘 이후인 경우 시작 예정', () => {
    expect(contractStatus({ is_active: true, valid_from: '2026-10-09', valid_to: '2026-12-31' }, today)).toBe('SCHEDULED');
  });

  it('4. ACTIVE: 오늘이 유효기간 내에 있거나 무기한(valid_to null)인 경우 활성', () => {
    expect(contractStatus({ is_active: true, valid_from: '2026-10-01', valid_to: '2026-10-31' }, today)).toBe('ACTIVE');
    expect(contractStatus({ is_active: true, valid_from: '2026-10-08', valid_to: null as any }, today)).toBe('ACTIVE');
    expect(contractStatus({ is_active: true }, today)).toBe('ACTIVE');
  });
});
