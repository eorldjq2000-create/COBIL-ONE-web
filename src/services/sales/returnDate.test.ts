import { describe, expect, it } from 'vitest';
import { validateReturnDate, computeRequestHash } from './returnDate';

describe('services/sales/returnDate - Unit Tests', () => {
  const fixedNow = new Date('2026-10-03T02:00:00.000Z'); // KST 2026-10-03 11:00:00

  it('형식 오류 시 400 INVALID_RETURN_DATE를 던진다', () => {
    const invalidFormats = ['20261003', '2026-1-3', '2026/10/03', 'invalid', '2026-10-3'];
    for (const val of invalidFormats) {
      expect(() => validateReturnDate(val, '2026-09-01', fixedNow)).toThrowError(
        expect.objectContaining({ status: 400, code: 'INVALID_RETURN_DATE' })
      );
    }
    expect(() => validateReturnDate(12345, '2026-09-01', fixedNow)).toThrowError(
      expect.objectContaining({ status: 400, code: 'INVALID_RETURN_DATE' })
    );
  });

  it('2026-02-31 등 존재하지 않는 달력일은 400 INVALID_RETURN_DATE를 던진다', () => {
    const nonExistent = ['2026-02-31', '2026-04-31', '2026-02-29', '2026-13-01', '2026-00-10'];
    for (const val of nonExistent) {
      expect(() => validateReturnDate(val, '2026-01-01', fixedNow)).toThrowError(
        expect.objectContaining({ status: 400, code: 'INVALID_RETURN_DATE' })
      );
    }
  });

  it('미래 날짜는 400 INVALID_RETURN_DATE를 던진다', () => {
    expect(() => validateReturnDate('2026-10-04', '2026-09-01', fixedNow)).toThrowError(
      expect.objectContaining({ status: 400, code: 'INVALID_RETURN_DATE' })
    );
    expect(() => validateReturnDate('2027-01-01', '2026-09-01', fixedNow)).toThrowError(
      expect.objectContaining({ status: 400, code: 'INVALID_RETURN_DATE' })
    );
  });

  it('출하일 이전 날짜는 400 INVALID_RETURN_DATE를 던진다', () => {
    expect(() => validateReturnDate('2026-09-19', '2026-09-20', fixedNow)).toThrowError(
      expect.objectContaining({ status: 400, code: 'INVALID_RETURN_DATE' })
    );
  });

  it('출하일 당일은 정상 통과한다', () => {
    const res = validateReturnDate('2026-09-20', '2026-09-20', fixedNow);
    expect(res).toBe('2026-09-20');
  });

  it('오늘 날짜는 정상 통과한다', () => {
    const res = validateReturnDate('2026-10-03', '2026-09-20', fixedNow);
    expect(res).toBe('2026-10-03');
  });

  it('미지정 시 오늘(KST)로 결정되며 UTC 15:30 경계에서도 익일 KST로 판정된다', () => {
    const normalRes = validateReturnDate(undefined, '2026-09-20', fixedNow);
    expect(normalRes).toBe('2026-10-03');

    const nullRes = validateReturnDate(null, '2026-09-20', fixedNow);
    expect(nullRes).toBe('2026-10-03');

    // UTC 2026-10-03 15:30:00 -> KST 2026-10-04 00:30:00
    const boundaryUtc = new Date('2026-10-03T15:30:00.000Z');
    const boundaryRes = validateReturnDate(undefined, '2026-09-20', boundaryUtc);
    expect(boundaryRes).toBe('2026-10-04');
  });

  it('computeRequestHash는 returned_at 유무 및 일자 변경에 따라 다른 해시를 생성한다', () => {
    const base = {
      shipmentId: 'SH-1',
      reason_code: 'DAMAGED',
      memo: '메모',
      restock: false,
      items: [{ item_id: 'ITEM-1', qty: 2 }],
    };

    const hashNoDate = computeRequestHash(base);
    const hashDate1 = computeRequestHash({ ...base, returned_at: '2026-10-01' });
    const hashDate2 = computeRequestHash({ ...base, returned_at: '2026-10-02' });

    expect(hashNoDate).not.toBe(hashDate1);
    expect(hashDate1).not.toBe(hashDate2);
    expect(computeRequestHash({ ...base, returned_at: '2026-10-01' })).toBe(hashDate1);
  });
});
