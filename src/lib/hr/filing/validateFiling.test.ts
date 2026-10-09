import { describe, expect, it } from 'vitest';
import { COMWEL_ACQ_2026 } from './forms/COMWEL_ACQ_2026';
import { COMWEL_LOSE_2026 } from './forms/COMWEL_LOSE_2026';
import { COMWEL_WAGE_TOTAL_2026 } from './forms/COMWEL_WAGE_TOTAL_2026';
import { COMWEL_DAILY_WORK_2026 } from './forms/COMWEL_DAILY_WORK_2026';
import { validateFiling } from './validateFiling';

describe('validateFiling (§10-2, §10-3)', () => {
  it('REQUIRED 검증: 필수 칸 누락 시 에러, skipRrn 시 resident_no 제외', () => {
    const rows = [{ uid: 'u1', employee_name: '', resident_no: '' }];
    const resNoSkip = validateFiling(COMWEL_ACQ_2026, rows, { skipRrn: false });
    expect(resNoSkip.errors.some((e) => e.field === 'employee_name' && e.code === 'REQUIRED')).toBe(true);
    expect(resNoSkip.errors.some((e) => e.field === 'resident_no' && e.code === 'REQUIRED')).toBe(true);

    const resSkip = validateFiling(COMWEL_ACQ_2026, rows, { skipRrn: true });
    expect(resSkip.errors.some((e) => e.field === 'employee_name' && e.code === 'REQUIRED')).toBe(true);
    expect(resSkip.errors.some((e) => e.field === 'resident_no')).toBe(false);
  });

  it('중복 대상자 DUPLICATE_PERSON 에러', () => {
    const rows = [
      { uid: 'u1', employee_name: '홍길동', resident_no: '9001011234568', acquired_at: '2026-01-01' },
      { uid: 'u1', employee_name: '홍길동2', resident_no: '9001011234568', acquired_at: '2026-01-02' },
    ];
    const res = validateFiling(COMWEL_ACQ_2026, rows);
    expect(res.errors).toContainEqual(
      expect.objectContaining({ row: 2, uid: 'u1', field: 'uid', code: 'DUPLICATE_PERSON' })
    );
  });

  it('사업장관리번호 SITE_NO_FORMAT 검증', () => {
    const rows = [
      { uid: 'u1', employee_name: '홍길동', resident_no: '9001011234568', insurance_site_no: '1234567890' },
    ];
    const res = validateFiling(COMWEL_ACQ_2026, rows, { skipRrn: true });
    expect(res.errors).toContainEqual(
      expect.objectContaining({ row: 1, field: 'insurance_site_no', code: 'SITE_NO_FORMAT' })
    );
  });

  it('날짜 검증: 취득일 > 상실일, 1900년 이전, 1년 이후는 DATE_ORDER', () => {
    const rowOrder = {
      uid: 'u1', employee_name: '홍길동', resident_no: '9001011234568',
      acquired_at: '2026-05-01', lost_at: '2026-04-01', reason_code: '11',
    };
    expect(validateFiling(COMWEL_LOSE_2026, [rowOrder], { skipRrn: true }).errors.some((e) => e.code === 'DATE_ORDER')).toBe(true);

    const rowOld = {
      uid: 'u2', employee_name: '이순신', resident_no: '9001011234568', acquired_at: '1899-12-31',
    };
    expect(validateFiling(COMWEL_ACQ_2026, [rowOld], { skipRrn: true }).errors.some((e) => e.code === 'DATE_ORDER')).toBe(true);

    const rowFarFuture = {
      uid: 'u3', employee_name: '강감찬', resident_no: '9001011234568',
      lost_at: '2029-01-01', reason_code: '11',
    };
    const nowMs = new Date('2026-03-01').getTime();
    expect(validateFiling(COMWEL_LOSE_2026, [rowFarFuture], { skipRrn: true, nowMs }).errors.some((e) => e.code === 'DATE_ORDER')).toBe(true);
  });

  it('코드표 밖 사유코드 CODE_INVALID 에러', () => {
    const row = {
      uid: 'u1', employee_name: '홍길동', resident_no: '9001011234568',
      lost_at: '2026-03-01', reason_code: '99',
    };
    const res = validateFiling(COMWEL_LOSE_2026, [row], { skipRrn: true });
    expect(res.errors).toContainEqual(
      expect.objectContaining({ row: 1, field: 'reason_code', code: 'CODE_INVALID' })
    );
  });

  it('보수총액 연간값 !== 월별 합 SUM_MISMATCH 에러', () => {
    const row = {
      uid: 'u1', employee_name: '홍길동', resident_no: '9001011234568',
      period_year: '2026', annual_wage_total: 30000000, months_worked: 12,
      monthly: [2000000, 2000000],
    };
    const res = validateFiling(COMWEL_WAGE_TOTAL_2026, [row], { skipRrn: true });
    expect(res.errors).toContainEqual(
      expect.objectContaining({ row: 1, field: 'annual_wage_total', code: 'SUM_MISMATCH' })
    );
  });

  it('모든 텍스트 칸에서 FORMULA_LIKE 경고 및 CONTROL_CHAR 오류', () => {
    const rowFormula = {
      uid: 'u1', employee_name: ' =SUM(A1)', resident_no: '9001011234568', acquired_at: '2026-01-01',
    };
    const resFormula = validateFiling(COMWEL_ACQ_2026, [rowFormula], { skipRrn: true });
    expect(resFormula.warnings).toContainEqual(
      expect.objectContaining({ row: 1, field: 'employee_name', code: 'FORMULA_LIKE' })
    );

    const rowControl = {
      uid: 'u2', employee_name: '홍\x00길동', resident_no: '9001011234568', acquired_at: '2026-01-01',
    };
    const resControl = validateFiling(COMWEL_ACQ_2026, [rowControl], { skipRrn: true });
    expect(resControl.errors).toContainEqual(
      expect.objectContaining({ row: 1, field: 'employee_name', code: 'CONTROL_CHAR' })
    );
  });

  it('CHARSET(표현불가), BYTE_LENGTH(바이트초과), AMOUNT_RANGE(음수)', () => {
    const formWithBytes = {
      ...COMWEL_ACQ_2026,
      columns: COMWEL_ACQ_2026.columns.map((c) =>
        c.key === 'employee_name' ? { ...c, bytes: 4 } : c
      ),
    };
    const row = {
      uid: 'u1',
      employee_name: '홍길동👍',
      resident_no: '9001011234568',
      standard_monthly_income: -500,
    };
    const res = validateFiling(formWithBytes, [row], { skipRrn: true });
    expect(res.errors.some((e) => e.code === 'CHARSET')).toBe(true);
    expect(res.errors.some((e) => e.code === 'BYTE_LENGTH')).toBe(true);
    expect(res.errors.some((e) => e.code === 'AMOUNT_RANGE')).toBe(true);
  });

  it('장부 불일치 시 PREMIUM_MISMATCH 경고 발생', () => {
    const row = {
      uid: 'u1', employee_name: '홍길동', resident_no: '9001011234568',
      period_year: '2026', annual_wage_total: 30000000, months_worked: 12,
    };
    const res = validateFiling(COMWEL_WAGE_TOTAL_2026, [row], {
      skipRrn: true,
      ledgerTotals: { u1: 28000000 },
    });
    expect(res.warnings).toContainEqual(
      expect.objectContaining({ row: 1, field: 'annual_wage_total', code: 'PREMIUM_MISMATCH' })
    );
  });

  it('D21 보충 칸 범위(0, 32, 745, 소수 2자리, 음수) 벗어나면 SUPPLEMENT_RANGE', () => {
    const rowInvalid = {
      uid: 'u1', employee_name: '일용직', resident_no: '9001011234568',
      period_month: '2026-03', work_days: 32, work_hours: 745, monthly_wage: -100,
    };
    const res = validateFiling(COMWEL_DAILY_WORK_2026, [rowInvalid], { skipRrn: true });
    expect(res.errors).toContainEqual(
      expect.objectContaining({ row: 1, field: 'work_days', code: 'SUPPLEMENT_RANGE' })
    );
    expect(res.errors).toContainEqual(
      expect.objectContaining({ row: 1, field: 'work_hours', code: 'SUPPLEMENT_RANGE' })
    );
    expect(res.errors).toContainEqual(
      expect.objectContaining({ row: 1, field: 'monthly_wage', code: 'SUPPLEMENT_RANGE' })
    );
  });

  it('§10-3 모든 결과 객체 JSON.stringify 에 입력 주민번호·이름·금액 원문 0회', () => {
    const secretName = '김극비주민';
    const secretRrn = '9001011234568';
    const secretAmount = 123456789;
    const row = {
      uid: 'u1',
      employee_name: `${secretName}=BAD`,
      resident_no: secretRrn,
      standard_monthly_income: secretAmount,
      insurance_site_no: '999',
    };
    const res = validateFiling(COMWEL_ACQ_2026, [row], { skipRrn: false });
    const serialized = JSON.stringify(res);
    expect(serialized).not.toContain(secretName);
    expect(serialized).not.toContain(secretRrn);
    expect(serialized).not.toContain(String(secretAmount));
  });
});
