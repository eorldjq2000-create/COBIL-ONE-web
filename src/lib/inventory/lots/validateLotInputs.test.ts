import { describe, it, expect } from 'vitest';
import { validateLotInputs, validateLotInputsOrThrow } from './validateLotInputs';

describe('validateLotInputs (LOT-2 입고 검증)', () => {
  const baseNow = new Date('2026-10-10T12:00:00+09:00').getTime();

  it('정상 입고 입력: 합계 일치 및 유효한 LOT', () => {
    const lots = [
      { lot_number: 'LOT-A1', qty: 5, expiration_date: '2026-12-31', mfg_date: '2026-10-01' },
      { lot_number: 'LOT-A2', qty: 5, expiration_date: '2027-01-01' },
    ];
    const res = validateLotInputs(lots, 10, { nowMs: baseNow, isFood: true });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.lines).toHaveLength(2);
      expect(res.lines[0].lot_number).toBe('LOT-A1');
      expect(res.lines[1].lot_number).toBe('LOT-A2');
    }
  });

  it('합계 ±1 불일치 거부', () => {
    const lots = [{ lot_number: 'LOT-A1', qty: 4 }];
    const resPlus = validateLotInputs(lots, 5, { nowMs: baseNow });
    expect(resPlus.ok).toBe(false);
    if (!resPlus.ok) {
      expect(resPlus.errors.some((e) => e.code === 'LOT_QTY_MISMATCH')).toBe(true);
    }

    const resMinus = validateLotInputs(lots, 3, { nowMs: baseNow });
    expect(resMinus.ok).toBe(false);
    if (!resMinus.ok) {
      expect(resMinus.errors.some((e) => e.code === 'LOT_QTY_MISMATCH')).toBe(true);
    }
  });

  it('수량 0, 소수, 음수 거부', () => {
    const invalidLots = [
      { lot_number: 'L1', qty: 0 },
      { lot_number: 'L2', qty: 1.5 },
      { lot_number: 'L3', qty: -2 },
    ];
    const res = validateLotInputs(invalidLots, 0, { nowMs: baseNow });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.filter((e) => e.code === 'LOT_QTY_INVALID')).toHaveLength(3);
    }
  });

  it('번호 공백, 41자, 한글, 특수문자 거부', () => {
    const badLots = [
      { lot_number: '   ', qty: 1 },
      { lot_number: 'A'.repeat(41), qty: 1 },
      { lot_number: '로트123', qty: 1 },
      { lot_number: 'LOT#99!', qty: 1 },
    ];
    const res = validateLotInputs(badLots, 4, { nowMs: baseNow });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.filter((e) => e.code === 'LOT_NUMBER_INVALID')).toHaveLength(4);
    }
  });

  it('소비기한 어제는 거부, 오늘은 통과, 내일은 통과', () => {
    // baseNow는 2026-10-10 KST
    const yesterday = [{ lot_number: 'L1', qty: 1, expiration_date: '2026-10-09' }];
    const resYesterday = validateLotInputs(yesterday, 1, { nowMs: baseNow });
    expect(resYesterday.ok).toBe(false);
    if (!resYesterday.ok) {
      expect(resYesterday.errors.some((e) => e.code === 'LOT_EXPIRED_ON_INBOUND')).toBe(true);
    }

    const today = [{ lot_number: 'L2', qty: 1, expiration_date: '2026-10-10' }];
    const resToday = validateLotInputs(today, 1, { nowMs: baseNow });
    expect(resToday.ok).toBe(true);

    const tomorrow = [{ lot_number: 'L3', qty: 1, expiration_date: '2026-10-11' }];
    const resTomorrow = validateLotInputs(tomorrow, 1, { nowMs: baseNow });
    expect(resTomorrow.ok).toBe(true);
  });

  it('제조일 > 소비기한 거부', () => {
    const lots = [{ lot_number: 'L1', qty: 1, mfg_date: '2026-10-15', expiration_date: '2026-10-12' }];
    const res = validateLotInputs(lots, 1, { nowMs: baseNow });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.some((e) => e.code === 'LOT_MFG_DATE_AFTER_EXPIRY')).toBe(true);
    }
  });

  it('같은 번호 두 줄 중복 거부', () => {
    const lots = [
      { lot_number: 'DUP-1', qty: 1 },
      { lot_number: 'DUP-1', qty: 1 },
    ];
    const res = validateLotInputs(lots, 2, { nowMs: baseNow });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.some((e) => e.code === 'LOT_NUMBER_DUP')).toBe(true);
    }
  });

  it('빈 번호 서버 자동 생성 (L{YYYYMMDD}-{4자})', () => {
    const lots = [{ qty: 3 }];
    const res = validateLotInputs(lots, 3, { nowMs: baseNow });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.lines[0].lot_number).toMatch(/^L20261010-[A-Z0-9]{4}$/);
    }
  });

  it('식품 품목인데 소비기한 빈칸이면 400 FOOD_EXPIRY_REQUIRED', () => {
    const lots = [{ lot_number: 'FOOD-1', qty: 1, expiration_date: '' }];
    const res = validateLotInputs(lots, 1, { nowMs: baseNow, isFood: true });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.some((e) => e.code === 'FOOD_EXPIRY_REQUIRED')).toBe(true);
    }

    expect(() => validateLotInputsOrThrow(lots, 1, { nowMs: baseNow, isFood: true })).toThrowError('FOOD_EXPIRY_REQUIRED');
  });
});
