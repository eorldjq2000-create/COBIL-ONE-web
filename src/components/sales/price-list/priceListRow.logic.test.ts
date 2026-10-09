import { describe, it, expect } from 'vitest';
import { periodRowActions } from './priceListRow.logic';

describe('priceListRow.logic — 단가표 기간 줄 액션 판정', () => {
  it('contract_id 만 있고 contract_no 없음 → EDITABLE', () => {
    const res = periodRowActions({
      contract_id: 'CTR_123',
    });
    expect(res).toEqual({ kind: 'EDITABLE', resumed: false });
  });

  it('contract_no 만 있고 contract_id 없음 → EDITABLE', () => {
    const res = periodRowActions({
      contract_no: 'SC-20261010-001',
    });
    expect(res).toEqual({ kind: 'EDITABLE', resumed: false });
  });

  it('contract_id와 contract_no 둘 다 있음 → CONTRACT', () => {
    const res = periodRowActions({
      contract_id: 'CTR_123',
      contract_no: 'SC-20261010-001',
    });
    expect(res).toEqual({
      kind: 'CONTRACT',
      contractId: 'CTR_123',
      contractNo: 'SC-20261010-001',
    });
  });

  it('빈 문자열 및 공백만 있는 경우 → EDITABLE', () => {
    expect(periodRowActions({ contract_id: '', contract_no: '' })).toEqual({
      kind: 'EDITABLE',
      resumed: false,
    });
    expect(periodRowActions({ contract_id: '   ', contract_no: 'SC-001' })).toEqual({
      kind: 'EDITABLE',
      resumed: false,
    });
    expect(periodRowActions({ contract_id: 'CTR_001', contract_no: '   ' })).toEqual({
      kind: 'EDITABLE',
      resumed: false,
    });
    expect(periodRowActions({})).toEqual({
      kind: 'EDITABLE',
      resumed: false,
    });
    expect(periodRowActions(null)).toEqual({
      kind: 'EDITABLE',
      resumed: false,
    });
  });

  it('resumed_by_contract 가 있으면 resumed: true 표시', () => {
    const res = periodRowActions({
      resumed_by_contract: 'CTR_PREV_001',
    });
    expect(res).toEqual({ kind: 'EDITABLE', resumed: true });
  });

  it('resumed_by_contract 가 빈 문자열/공백이면 resumed: false', () => {
    expect(periodRowActions({ resumed_by_contract: '' })).toEqual({
      kind: 'EDITABLE',
      resumed: false,
    });
    expect(periodRowActions({ resumed_by_contract: '   ' })).toEqual({
      kind: 'EDITABLE',
      resumed: false,
    });
  });
});
