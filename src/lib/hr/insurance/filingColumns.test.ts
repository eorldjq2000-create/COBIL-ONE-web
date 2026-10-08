import { describe, it, expect } from 'vitest';
import {
  FILING_LAYOUT_VERIFIED,
  ACQUIRE_STANDARD_COLUMNS,
  PENSION_ACQUIRE_COLUMNS,
  HEALTH_ACQUIRE_COLUMNS,
  EMPLOYMENT_ACQUIRE_COLUMNS,
  INDUSTRIAL_ACQUIRE_COLUMNS,
  LOSE_STANDARD_COLUMNS,
  LOSE_REASON_CODES,
  ACQUIRE_REASON_CODES,
  resolveLoseReasonCode,
  resolveAcquireReasonCode,
  validateHrFilingProfile,
  type HrFilingProfile,
} from './filingColumns';

describe('filingColumns', () => {
  it('layoutVerified는 항상 false여야 한다 (T4 규격)', () => {
    expect(FILING_LAYOUT_VERIFIED).toBe(false);
  });

  it('취득 내부 표준 열 상수가 올바르게 정의되어 있어야 한다', () => {
    expect(ACQUIRE_STANDARD_COLUMNS.length).toBeGreaterThan(0);
    const ids = ACQUIRE_STANDARD_COLUMNS.map((c) => c.id);
    expect(ids).toContain('employee_name');
    expect(ids).toContain('resident_no');
    expect(ids).toContain('acquired_at');
    expect(ids).toContain('standard_monthly_income');
    expect(ids).toContain('pension_target');
  });

  it('기관별 4대보험 취득 열 묶음이 존재해야 한다', () => {
    expect(PENSION_ACQUIRE_COLUMNS.map((c) => c.id)).toContain('standard_monthly_income');
    expect(HEALTH_ACQUIRE_COLUMNS.map((c) => c.id)).toContain('standard_monthly_income');
    expect(EMPLOYMENT_ACQUIRE_COLUMNS.map((c) => c.id)).toContain('reason_code');
    expect(INDUSTRIAL_ACQUIRE_COLUMNS.map((c) => c.id)).toContain('reason_code');
  });

  it('상실 내부 표준 열 상수가 올바르게 정의되어 있어야 한다', () => {
    const ids = LOSE_STANDARD_COLUMNS.map((c) => c.id);
    expect(ids).toContain('employee_name');
    expect(ids).toContain('resident_no');
    expect(ids).toContain('lost_at');
    expect(ids).toContain('reason_code');
  });

  it('상실 사유코드가 기본 퇴사(11)로 매핑되어야 한다', () => {
    expect(LOSE_REASON_CODES['11']).toBe('퇴사');
    expect(resolveLoseReasonCode()).toBe('11');
    expect(resolveLoseReasonCode('퇴사')).toBe('11');
    expect(resolveLoseReasonCode('자진퇴사')).toBe('11');
    expect(resolveLoseReasonCode('22')).toBe('22');
  });

  it('미확정 상실 사유코드는 공란("")으로 반환되어야 한다', () => {
    expect(resolveLoseReasonCode('999')).toBe('');
    expect(resolveLoseReasonCode('UNKNOWN')).toBe('');
  });

  it('취득 사유코드가 올바르게 매핑되어야 한다', () => {
    expect(ACQUIRE_REASON_CODES['1']).toBe('18세이상 당연취득');
    expect(resolveAcquireReasonCode()).toBe('1');
    expect(resolveAcquireReasonCode('입사')).toBe('1');
    expect(resolveAcquireReasonCode('999')).toBe('');
  });

  it('사업장 정보 유효성 검증: 정상 프로필은 통과해야 한다', () => {
    const validProfile: HrFilingProfile = {
      business_reg_no: '123-45-67890',
      insurance_site_no: '98765432100',
      employer_name: '홍길동',
      company_name: '주식회사 코빌',
    };
    expect(() => validateHrFilingProfile(validProfile)).not.toThrow();
  });

  it('사업장 정보 누락 시 에러(Err)를 발생시켜야 한다', () => {
    expect(() => validateHrFilingProfile(null)).toThrow('사업장 정보가 누락되었습니다.');
    expect(() =>
      validateHrFilingProfile({
        business_reg_no: '',
        insurance_site_no: '123',
        employer_name: '홍',
      })
    ).toThrow('사업자등록번호가 누락되었습니다.');
    expect(() =>
      validateHrFilingProfile({
        business_reg_no: '123-45-67890',
        insurance_site_no: '  ',
        employer_name: '홍',
      })
    ).toThrow('사업장관리번호가 누락되었습니다.');
    expect(() =>
      validateHrFilingProfile({
        business_reg_no: '123-45-67890',
        insurance_site_no: '123',
        employer_name: '',
      })
    ).toThrow('대표자명이 누락되었습니다.');
  });
});
