import type { FilingFormDef } from './forms/types';
import { validateRrn } from './validateRrn';
import {
  amountInRange,
  eucKrByteLength,
  hasControlChar,
  isEucKrRepresentable,
  isFormulaLike,
  isValidBusinessSiteNo,
  isValidDate8,
  validateDateOrder,
  validateSupplementRanges,
  type FilingValidationError,
} from './validateRules';

export type { FilingValidationError };

export interface ValidateFilingOptions {
  skipRrn?: boolean;
  nowMs?: number;
  ledgerTotals?: Record<string, number> | Map<string, number>;
}

export interface ValidateFilingResult {
  errors: FilingValidationError[];
  warnings: FilingValidationError[];
}

export function validateFiling(
  form: FilingFormDef,
  rows: Array<Record<string, any>>,
  options: ValidateFilingOptions = {}
): ValidateFilingResult {
  const errors: FilingValidationError[] = [];
  const warnings: FilingValidationError[] = [];
  const seenUids = new Set<string>();

  rows.forEach((row, idx) => {
    const rowNum = idx + 1;
    const uid = String(row.uid ?? '');

    // 1. 중복 대상자 검사 (DUPLICATE_PERSON)
    if (seenUids.has(uid)) {
      errors.push({ row: rowNum, uid, field: 'uid', code: 'DUPLICATE_PERSON' });
    } else if (uid) {
      seenUids.add(uid);
    }

    // 2. 사업장관리번호 검사 (SITE_NO_FORMAT)
    const rawSiteNo = row.insurance_site_no ?? row.site_no;
    if (rawSiteNo !== undefined && rawSiteNo !== null && rawSiteNo !== '') {
      if (!isValidBusinessSiteNo(rawSiteNo)) {
        const field = row.insurance_site_no !== undefined ? 'insurance_site_no' : 'site_no';
        errors.push({ row: rowNum, uid, field, code: 'SITE_NO_FORMAT' });
      }
    }

    // 3. 서식 정의 열별 검사
    for (const col of form.columns) {
      const field = col.key;
      const val = row[field];
      const isRrnCol = col.source === 'RRN' || field === 'resident_no';

      const isEmpty =
        val === undefined ||
        val === null ||
        val === '' ||
        (typeof val === 'string' && val.trim() === '');

      if (col.required) {
        if (options.skipRrn && isRrnCol) {
          // skipRrn 시 RRN 필수 검사 건너뜀
        } else if (isEmpty) {
          errors.push({ row: rowNum, uid, field, code: 'REQUIRED' });
          continue;
        }
      } else if (isEmpty) {
        continue;
      }

      if (!options.skipRrn && isRrnCol) {
        const rrnRes = validateRrn(val);
        for (const c of rrnRes.errors) {
          errors.push({ row: rowNum, uid, field, code: c });
        }
        for (const c of rrnRes.warnings) {
          warnings.push({ row: rowNum, uid, field, code: c });
        }
      }

      if (typeof val === 'string') {
        if (hasControlChar(val)) {
          errors.push({ row: rowNum, uid, field, code: 'CONTROL_CHAR' });
        }
        if (isFormulaLike(val)) {
          warnings.push({ row: rowNum, uid, field, code: 'FORMULA_LIKE' });
        }
        if (!isEucKrRepresentable(val)) {
          errors.push({ row: rowNum, uid, field, code: 'CHARSET' });
        }
        if (col.bytes != null && col.bytes > 0) {
          if (eucKrByteLength(val) > col.bytes) {
            errors.push({ row: rowNum, uid, field, code: 'BYTE_LENGTH' });
          }
        }
      }

      if (col.codeTable && col.codeTable.length > 0) {
        const strVal = String(val).trim();
        if (!col.codeTable.includes(strVal)) {
          errors.push({ row: rowNum, uid, field, code: 'CODE_INVALID' });
        }
      }

      if (col.type === 'amount' && !amountInRange(val)) {
        errors.push({ row: rowNum, uid, field, code: 'AMOUNT_RANGE' });
      }

      if (col.type === 'date8' && !isValidDate8(val)) {
        errors.push({ row: rowNum, uid, field, code: 'DATE_INVALID' });
      }
    }

    // 4. 날짜 순서 및 범위 검사 (DATE_ORDER)
    const dateErrors = validateDateOrder(row, rowNum, options.nowMs);
    errors.push(...dateErrors);

    // 5. 합계 일치 검사 (SUM_MISMATCH)
    if (Array.isArray(row.monthly)) {
      const annualVal = row.annual_wage_total ?? row.gross_pay;
      if (annualVal !== undefined && annualVal !== null) {
        const sumMonthly = row.monthly.reduce(
          (sum: number, m: unknown) => sum + (Number(m) || 0),
          0
        );
        if (Number(annualVal) !== sumMonthly) {
          const field = row.annual_wage_total !== undefined ? 'annual_wage_total' : 'gross_pay';
          errors.push({ row: rowNum, uid, field, code: 'SUM_MISMATCH' });
        }
      }
    }

    // 6. 장부 보수총액 불일치 경고 (PREMIUM_MISMATCH)
    if (options.ledgerTotals) {
      const ledgerVal =
        options.ledgerTotals instanceof Map
          ? options.ledgerTotals.get(uid)
          : options.ledgerTotals[uid];
      if (ledgerVal !== undefined) {
        const wageTotal = row.annual_wage_total ?? row.standard_monthly_income;
        if (wageTotal !== undefined && Number(wageTotal) !== ledgerVal) {
          const field =
            row.annual_wage_total !== undefined ? 'annual_wage_total' : 'standard_monthly_income';
          warnings.push({ row: rowNum, uid, field, code: 'PREMIUM_MISMATCH' });
        }
      }
    }

    // 7. D21 보충 칸 범위 검사 (SUPPLEMENT_RANGE)
    const suppErrors = validateSupplementRanges(row, rowNum);
    errors.push(...suppErrors);
  });

  return { errors, warnings };
}
