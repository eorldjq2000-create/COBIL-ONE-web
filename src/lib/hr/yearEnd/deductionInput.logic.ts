import type { YearEndDeductionInputs } from './types';

export const ALLOWED_DEDUCTION_KEYS = new Set([
  'dependents_count',
  'children_8_20',
  'year',
  'uid',
  'employee_uid',
  'version',
  'entered_by',
  'updated_at',
  'branch_uid',
]);

export interface DeductionValidationResult {
  valid: boolean;
  errors: string[];
  data?: YearEndDeductionInputs & {
    year?: number | string;
    uid?: string;
    employee_uid?: string;
    [key: string]: unknown;
  };
}

export function validateDeductionInput(input: unknown): DeductionValidationResult {
  const errors: string[] = [];
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { valid: false, errors: ['공제 입력값은 객체여야 합니다.'] };
  }

  const raw = input as Record<string, unknown>;

  for (const k of Object.keys(raw)) {
    if (/^(resident_?id|rrn|resident_?number)$/i.test(k)) {
      errors.push('주민등록번호 관련 키는 허용되지 않습니다.');
      return { valid: false, errors };
    }
    if (!ALLOWED_DEDUCTION_KEYS.has(k)) {
      errors.push(`알 수 없는 공제 입력 키는 허용되지 않습니다: ${k}`);
    }
  }

  if (raw.dependents_count === undefined || raw.dependents_count === null) {
    errors.push('기본공제 인원(dependents_count)은 필수 항목입니다.');
  } else if (typeof raw.dependents_count === 'string') {
    errors.push('문자열 숫자는 허용되지 않습니다. (dependents_count)');
  } else if (
    typeof raw.dependents_count !== 'number' ||
    !Number.isInteger(raw.dependents_count) ||
    raw.dependents_count < 1 ||
    raw.dependents_count > 20
  ) {
    errors.push('기본공제 인원(dependents_count)은 1~20 사이의 정수여야 합니다.');
  }

  const depCount = typeof raw.dependents_count === 'number' ? raw.dependents_count : 1;

  let childrenCount = 0;
  if (raw.children_8_20 !== undefined && raw.children_8_20 !== null) {
    if (typeof raw.children_8_20 === 'string') {
      errors.push('문자열 숫자는 허용되지 않습니다. (children_8_20)');
    } else if (
      typeof raw.children_8_20 !== 'number' ||
      !Number.isInteger(raw.children_8_20) ||
      raw.children_8_20 < 0
    ) {
      errors.push('8~20세 자녀 수(children_8_20)는 0 이상의 정수여야 합니다.');
    } else if (raw.children_8_20 > depCount - 1) {
      errors.push(
        `8~20세 자녀 수(${raw.children_8_20})는 본인을 제외한 기본공제 인원(${depCount - 1}명)을 초과할 수 없습니다.`
      );
    } else {
      childrenCount = raw.children_8_20;
    }
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    errors: [],
    data: {
      ...raw,
      dependents_count: depCount,
      children_8_20: childrenCount,
    },
  };
}

export function deductionInput(input: unknown): YearEndDeductionInputs {
  const result = validateDeductionInput(input);
  if (!result.valid || !result.data) {
    throw new Error(result.errors.join('; '));
  }
  return {
    dependents_count: result.data.dependents_count,
    children_8_20: result.data.children_8_20,
  };
}

export const parseDeductionInput = deductionInput;
deductionInput.validate = validateDeductionInput;
deductionInput.parse = deductionInput;
