import { describe, expect, it } from 'vitest';
import { validateRrn } from './validateRrn';

function calculateCheckDigit(first12: string): number {
  const weights = [2, 3, 4, 5, 6, 7, 8, 9, 2, 3, 4, 5];
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += parseInt(first12.charAt(i), 10) * weights[i];
  }
  return (11 - (sum % 11)) % 10;
}

describe('validateRrn (§10-1)', () => {
  it('검증식이 일치하는 정상 주민번호는 ok:true, warnings/errors 비어있음', () => {
    const base12 = '900101123456';
    const check = calculateCheckDigit(base12);
    const validRrn = `${base12}${check}`;

    const res = validateRrn(validRrn);
    expect(res.ok).toBe(true);
    expect(res.normalized).toBe(validRrn);
    expect(res.errors).toEqual([]);
    expect(res.warnings).toEqual([]);
  });

  it('마지막 자리 체크섬만 틀리면 ok:true 이며 경고만 발생 (RRN_CHECKSUM)', () => {
    const base12 = '900101123456';
    const check = calculateCheckDigit(base12);
    const wrongCheck = (check + 1) % 10;
    const rrnWrongCheck = `${base12}${wrongCheck}`;

    const res = validateRrn(rrnWrongCheck);
    expect(res.ok).toBe(true);
    expect(res.errors).toEqual([]);
    expect(res.warnings).toEqual(['RRN_CHECKSUM']);
  });

  it('하이픈 및 공백은 정규화되어 통과', () => {
    const base12 = '900101123456';
    const check = calculateCheckDigit(base12);
    const validWithHyphen = ` 900101 - 123456${check} `;

    const res = validateRrn(validWithHyphen);
    expect(res.ok).toBe(true);
    expect(res.normalized).toBe(`${base12}${check}`);
  });

  it('12자리, 14자리, 영문 섞임은 RRN_FORMAT 오류', () => {
    expect(validateRrn('900101123456').errors).toEqual(['RRN_FORMAT']);
    expect(validateRrn('90010112345678').errors).toEqual(['RRN_FORMAT']);
    expect(validateRrn('900101123456A').errors).toEqual(['RRN_FORMAT']);
  });

  it('생년월일이 달력상 존재하지 않으면 RRN_FORMAT 오류 (예: 900230)', () => {
    const res = validateRrn('9002301234567');
    expect(res.ok).toBe(false);
    expect(res.errors).toEqual(['RRN_FORMAT']);
  });

  it('7번째 자리가 0 또는 9이면 RRN_FORMAT 오류', () => {
    expect(validateRrn('9001010234567').errors).toEqual(['RRN_FORMAT']);
    expect(validateRrn('9001019234567').errors).toEqual(['RRN_FORMAT']);
  });

  it('7번째 자리가 5~8(외국인)인 경우 정상 통과', () => {
    for (const g of ['5', '6', '7', '8']) {
      const year = g === '5' || g === '6' ? '90' : '05';
      const base12 = `${year}0101${g}23456`;
      const check = calculateCheckDigit(base12);
      const res = validateRrn(`${base12}${check}`);
      expect(res.ok).toBe(true);
      expect(res.errors).toEqual([]);
    }
  });

  it('2000년대생(7번째 자리 3, 4) 정상 통과', () => {
    const baseMale = '010101323456';
    const checkMale = calculateCheckDigit(baseMale);
    const resMale = validateRrn(`${baseMale}${checkMale}`);
    expect(resMale.ok).toBe(true);

    const baseFemale = '010101423456';
    const checkFemale = calculateCheckDigit(baseFemale);
    const resFemale = validateRrn(`${baseFemale}${checkFemale}`);
    expect(resFemale.ok).toBe(true);
  });

  it('빈 값(null, undefined, 빈 문자열, 공백/하이픈만)은 ok:false만 반환', () => {
    expect(validateRrn(null)).toEqual({ ok: false, errors: [], warnings: [] });
    expect(validateRrn(undefined)).toEqual({ ok: false, errors: [], warnings: [] });
    expect(validateRrn('')).toEqual({ ok: false, errors: [], warnings: [] });
    expect(validateRrn('   -   ')).toEqual({ ok: false, errors: [], warnings: [] });
  });

  it('§10-3 오류 목록에 원문 주민번호 값이 들어있지 않음', () => {
    const secretRrn = '9002301234567';
    const res = validateRrn(secretRrn);
    const serialized = JSON.stringify(res.errors);
    expect(serialized).not.toContain(secretRrn);
  });
});
