import { describe, it, expect } from 'vitest';
import { applyPeriod, ClientPriceError, PricePeriod } from './clientPrice';

describe('clientPrice — 계약 단가 기간 잠금 (CONTRACT_LOCKED)', () => {
  const todayKst = '2026-10-09';

  const contractPeriod: PricePeriod = {
    version: 1,
    unit_price: 1000,
    valid_from: '2026-11-01',
    valid_to: '2026-11-30',
    contract_id: 'CTR-100',
    contract_no: 'C-2026-001',
  };

  it('계약 기간 수정 시 opts 없으면 CONTRACT_LOCKED 에러 발생', () => {
    expect(() =>
      applyPeriod(
        [contractPeriod],
        { unit_price: 1200, valid_from: '2026-11-01', valid_to: '2026-11-30' },
        todayKst,
        2,
        1
      )
    ).toThrowError(ClientPriceError);

    try {
      applyPeriod(
        [contractPeriod],
        { unit_price: 1200, valid_from: '2026-11-01', valid_to: '2026-11-30' },
        todayKst,
        2,
        1
      );
    } catch (e) {
      const err = e as ClientPriceError;
      expect(err.code).toBe('CONTRACT_LOCKED');
      expect(err.message).toBe('계약으로 정해진 단가 기간은 계약 화면에서만 바꿀 수 있습니다.');
    }
  });

  it('같은 contractId 로 수정 시 잠금 통과', () => {
    const res = applyPeriod(
      [contractPeriod],
      { unit_price: 1300, valid_from: '2026-11-01', valid_to: '2026-11-30' },
      todayKst,
      2,
      1,
      { contractId: 'CTR-100' }
    );
    expect(res.updatedPeriod.unit_price).toBe(1300);
    expect(res.updatedPeriod.contract_id).toBe('CTR-100');
    expect(res.updatedPeriod.version).toBe(2);
  });

  it('다른 contractId 로 수정 시 잠금 에러 발생', () => {
    expect(() =>
      applyPeriod(
        [contractPeriod],
        { unit_price: 1300, valid_from: '2026-11-01', valid_to: '2026-11-30' },
        todayKst,
        2,
        1,
        { contractId: 'CTR-DIFFERENT' }
      )
    ).toThrowError(ClientPriceError);

    try {
      applyPeriod(
        [contractPeriod],
        { unit_price: 1300, valid_from: '2026-11-01', valid_to: '2026-11-30' },
        todayKst,
        2,
        1,
        { contractId: 'CTR-DIFFERENT' }
      );
    } catch (e) {
      expect((e as ClientPriceError).code).toBe('CONTRACT_LOCKED');
    }
  });

  it('계약 기간을 자동 종료시키는 새 기간 추가: 다른/없는 contractId 면 잠금, 같은 contractId 면 통과', () => {
    const openContractPeriod: PricePeriod = {
      version: 1,
      unit_price: 1000,
      valid_from: '2026-11-01',
      valid_to: null,
      contract_id: 'CTR-100',
    };

    // 1) opts 없이 추가 -> 잠금
    expect(() =>
      applyPeriod(
        [openContractPeriod],
        { unit_price: 1500, valid_from: '2026-12-01', valid_to: null },
        todayKst,
        2
      )
    ).toThrowError(ClientPriceError);

    // 2) 다른 contractId -> 잠금
    expect(() =>
      applyPeriod(
        [openContractPeriod],
        { unit_price: 1500, valid_from: '2026-12-01', valid_to: null },
        todayKst,
        2,
        undefined,
        { contractId: 'CTR-OTHER' }
      )
    ).toThrowError(ClientPriceError);

    // 3) 같은 contractId -> 통과 및 자동 종료 정상 수행
    const res = applyPeriod(
      [openContractPeriod],
      { unit_price: 1500, valid_from: '2026-12-01', valid_to: null },
      todayKst,
      2,
      undefined,
      { contractId: 'CTR-100' }
    );
    expect(res.autoClosedPeriod).toBeDefined();
    expect(res.autoClosedPeriod?.valid_to).toBe('2026-11-30');
    expect(res.autoClosedPeriod?.contract_id).toBe('CTR-100');
    expect(res.updatedPeriod.valid_from).toBe('2026-12-01');
  });

  it('계약 없는 기간 수정·추가는 기존과 같은 결과(대표 2건)', () => {
    const normalPeriod: PricePeriod = {
      version: 1,
      unit_price: 1000,
      valid_from: '2026-11-01',
      valid_to: null,
    };

    // 대표 1: 일반 기간 수정
    const editRes = applyPeriod(
      [normalPeriod],
      { unit_price: 1100, valid_from: '2026-11-01', valid_to: null },
      todayKst,
      2,
      1
    );
    expect(editRes.updatedPeriod.unit_price).toBe(1100);

    // 대표 2: 일반 무기한 기간 자동 종료 새 기간 추가
    const addRes = applyPeriod(
      [normalPeriod],
      { unit_price: 1200, valid_from: '2026-12-01', valid_to: null },
      todayKst,
      2
    );
    expect(addRes.autoClosedPeriod?.valid_to).toBe('2026-11-30');
    expect(addRes.updatedPeriod.unit_price).toBe(1200);
  });

  it('없는 editVersion 지정 시 기존 PRICE_NOT_FOUND 에러 발생', () => {
    expect(() =>
      applyPeriod(
        [contractPeriod],
        { unit_price: 1200, valid_from: '2026-11-01' },
        todayKst,
        2,
        999
      )
    ).toThrowError(ClientPriceError);

    try {
      applyPeriod(
        [contractPeriod],
        { unit_price: 1200, valid_from: '2026-11-01' },
        todayKst,
        2,
        999
      );
    } catch (e) {
      expect((e as ClientPriceError).code).toBe('PRICE_NOT_FOUND');
    }
  });
});
