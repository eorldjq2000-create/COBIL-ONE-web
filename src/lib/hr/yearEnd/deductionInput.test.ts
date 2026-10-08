import { describe, expect, it } from 'vitest';
import {
  deductionInput,
  validateDeductionInput,
} from './deductionInput.logic';

describe('deductionInput.logic - 연말정산 공제 입력 검증 테스트', () => {
  it('정상 입력 - 본인 포함 3명, 8~20세 자녀 1명', () => {
    const valid = { dependents_count: 3, children_8_20: 1 };
    const res = validateDeductionInput(valid);
    expect(res.valid).toBe(true);
    expect(res.data?.dependents_count).toBe(3);
    expect(res.data?.children_8_20).toBe(1);

    const parsed = deductionInput(valid);
    expect(parsed.dependents_count).toBe(3);
    expect(parsed.children_8_20).toBe(1);
  });

  it('자녀 수 생략 시 기본값 0으로 처리된다', () => {
    const valid = { dependents_count: 1 };
    const parsed = deductionInput(valid);
    expect(parsed.dependents_count).toBe(1);
    expect(parsed.children_8_20).toBe(0);
  });

  it('dependents_count 범위 검증 - 1~20 정수만 허용, 0이나 21, 음수는 거부된다', () => {
    expect(() => deductionInput({ dependents_count: 0 })).toThrow();
    expect(() => deductionInput({ dependents_count: 21 })).toThrow();
    expect(() => deductionInput({ dependents_count: -1 })).toThrow();
    expect(() => deductionInput({ dependents_count: 2.5 })).toThrow();
    expect(validateDeductionInput({ dependents_count: 20 }).valid).toBe(true);
    expect(validateDeductionInput({ dependents_count: 1 }).valid).toBe(true);
  });

  it('문자열 숫자는 엄격히 거부된다 (문자열 숫자 거부 규격)', () => {
    expect(() => deductionInput({ dependents_count: '2' as any })).toThrow();
    expect(() => deductionInput({ dependents_count: 2, children_8_20: '1' as any })).toThrow();
    const res = validateDeductionInput({ dependents_count: '3' as any });
    expect(res.valid).toBe(false);
    expect(res.errors[0]).toContain('문자열 숫자');
  });

  it('children_8_20 범위 검증 - children > dependents - 1 은 거부된다', () => {
    // 본인 1명일 때 자녀 1명은 불가능 (dependents_count - 1 = 0)
    expect(() => deductionInput({ dependents_count: 1, children_8_20: 1 })).toThrow();
    // 3명일 때 자녀 3명은 불가능 (최대 2명)
    expect(() => deductionInput({ dependents_count: 3, children_8_20: 3 })).toThrow();
    // 음수 자녀 수 거부
    expect(() => deductionInput({ dependents_count: 3, children_8_20: -1 })).toThrow();
  });

  it('알 수 없는 키(기본 항목 외)가 포함되면 거부된다', () => {
    const invalidObj = {
      dependents_count: 2,
      medical_expense: 5000000,
    };
    expect(() => deductionInput(invalidObj)).toThrow();
    const res = validateDeductionInput(invalidObj);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes('알 수 없는'))).toBe(true);
  });

  it('주민등록번호 관련 키(resident_id, rrn) 포함 시 즉시 거부된다', () => {
    const withResidentId = {
      dependents_count: 2,
      resident_id: '900101-1234567',
    };
    expect(() => deductionInput(withResidentId)).toThrow();
    const res1 = validateDeductionInput(withResidentId);
    expect(res1.valid).toBe(false);
    expect(res1.errors[0]).toContain('주민등록번호');

    const withRrn = {
      dependents_count: 2,
      rrn: '9001011234567',
    };
    expect(() => deductionInput(withRrn)).toThrow();
    const res2 = validateDeductionInput(withRrn);
    expect(res2.valid).toBe(false);
  });

  it('기본 메타데이터 키(year, uid, branch_uid)는 허용된다', () => {
    const withMeta = {
      year: 2026,
      uid: 'emp-1',
      branch_uid: 'hq',
      dependents_count: 2,
      children_8_20: 1,
    };
    expect(validateDeductionInput(withMeta).valid).toBe(true);
    const parsed = deductionInput(withMeta);
    expect(parsed.dependents_count).toBe(2);
    expect(parsed.children_8_20).toBe(1);
  });

  it('null 또는 비객체 입력 시 거부된다', () => {
    expect(() => deductionInput(null)).toThrow();
    expect(() => deductionInput(undefined)).toThrow();
    expect(() => deductionInput('invalid')).toThrow();
    expect(() => deductionInput([1, 2, 3])).toThrow();
  });
});
