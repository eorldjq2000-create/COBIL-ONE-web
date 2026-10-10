import { describe, it, expect } from 'vitest';
import { validateLotInputs } from './validateLotInputs';

describe('validateLotInputs.l6 (L6-1 옵션 보강 검증)', () => {
  const baseNow = new Date('2026-10-10T12:00:00+09:00').getTime(); // 2026-10-10 KST
  const expiredLot = { lot_number: 'LOT-EXP', qty: 5, expiration_date: '2026-09-01' };

  it('1. allowExpired=false, skipQtyCheck=false (기본값): 지난 날짜 거부, 수량 불일치 거부', () => {
    const resExp = validateLotInputs([expiredLot], 5, { nowMs: baseNow });
    expect(resExp.ok).toBe(false);
    if (!resExp.ok) {
      expect(resExp.errors.some((e) => e.code === 'LOT_EXPIRED_ON_INBOUND')).toBe(true);
    }

    const validLot = { lot_number: 'LOT-OK', qty: 5, expiration_date: '2026-12-31' };
    const resQty = validateLotInputs([validLot], 10, { nowMs: baseNow });
    expect(resQty.ok).toBe(false);
    if (!resQty.ok) {
      expect(resQty.errors.some((e) => e.code === 'LOT_QTY_MISMATCH')).toBe(true);
    }
  });

  it('2. allowExpired=true, skipQtyCheck=false: 지난 날짜 허용, 수량 불일치 거부', () => {
    const res = validateLotInputs([expiredLot], 5, {
      nowMs: baseNow,
      allowExpired: true,
      skipQtyCheck: false,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.lines[0].lot_number).toBe('LOT-EXP');
      expect(res.lines[0].expiration_date).toBe('2026-09-01');
    }

    const resQty = validateLotInputs([expiredLot], 10, {
      nowMs: baseNow,
      allowExpired: true,
      skipQtyCheck: false,
    });
    expect(resQty.ok).toBe(false);
    if (!resQty.ok) {
      expect(resQty.errors.some((e) => e.code === 'LOT_QTY_MISMATCH')).toBe(true);
    }
  });

  it('3. allowExpired=false, skipQtyCheck=true: 지난 날짜 거부, 수량 불일치 통과', () => {
    const resExp = validateLotInputs([expiredLot], 10, {
      nowMs: baseNow,
      allowExpired: false,
      skipQtyCheck: true,
    });
    expect(resExp.ok).toBe(false);
    if (!resExp.ok) {
      expect(resExp.errors.some((e) => e.code === 'LOT_EXPIRED_ON_INBOUND')).toBe(true);
      expect(resExp.errors.some((e) => e.code === 'LOT_QTY_MISMATCH')).toBe(false);
    }

    const validLot = { lot_number: 'LOT-OK', qty: 5, expiration_date: '2026-12-31' };
    const resQty = validateLotInputs([validLot], 10, {
      nowMs: baseNow,
      allowExpired: false,
      skipQtyCheck: true,
    });
    expect(resQty.ok).toBe(true);
    if (resQty.ok) {
      expect(resQty.lines[0].qty).toBe(5);
    }
  });

  it('4. allowExpired=true, skipQtyCheck=true: 지난 날짜 허용 및 수량 불일치 통과', () => {
    const res = validateLotInputs([expiredLot], 0, {
      nowMs: baseNow,
      allowExpired: true,
      skipQtyCheck: true,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.lines[0].lot_number).toBe('LOT-EXP');
      expect(res.lines[0].qty).toBe(5);
    }
  });

  it('5. 지난 날짜 형식 오류(2026-13-45)는 allowExpired=true에서도 거부', () => {
    const badDateLot = { lot_number: 'LOT-BAD', qty: 5, expiration_date: '2026-13-45' };
    const res = validateLotInputs([badDateLot], 5, {
      nowMs: baseNow,
      allowExpired: true,
    });
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.errors.some((e) => e.code === 'LOT_DATE_FORMAT_INVALID')).toBe(true);
    }
  });

  it('6. 합계 불일치 skip (skipQtyCheck=true)', () => {
    const validLot = { lot_number: 'LOT-OK', qty: 3, expiration_date: '2026-12-31' };
    const res = validateLotInputs([validLot], 100, {
      nowMs: baseNow,
      skipQtyCheck: true,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.lines[0].qty).toBe(3);
    }
  });
});
