import {
  STATEMENT_LAYOUT_VERIFIED,
  STATEMENT_STANDARD_COLUMNS,
  NOTICE_STATEMENT_UNVERIFIED,
  UNVERIFIED_DISCLAIMER,
  escapeCsvCell,
  type StatementEmployeeInput,
  type StatementRow,
  type StatementTableResult,
} from './statementColumns';
import { sanitizeEmployeeName } from './receiptData.logic';

export {
  escapeCsvCell,
  type StatementEmployeeInput,
  type StatementRow,
  type StatementTableResult,
};

export function buildStatementRows(
  employees: StatementEmployeeInput[],
  options?: { verified?: boolean }
): StatementTableResult {
  const isVerified = Boolean(options?.verified ?? false);
  const warningNote = isVerified ? '' : UNVERIFIED_DISCLAIMER;
  const notice = isVerified ? '' : NOTICE_STATEMENT_UNVERIFIED;

  const rows: StatementRow[] = employees.map((emp, i) => {
    const rawMonths = typeof emp.monthsCount === 'number'
      ? emp.monthsCount
      : Array.isArray(emp.months) ? emp.months.length : 12;
    const monthsCount = Math.max(1, Math.min(12, Math.floor(rawMonths)));
    const isPartialYear = monthsCount < 12;
    const periodLabel = isPartialYear ? `${monthsCount}개월 (12개월 미만)` : `${monthsCount}개월`;

    const gross = Math.floor(emp.gross ?? emp.annual?.gross ?? emp.annual?.taxablePay ?? 0);
    const nonTaxable = Math.floor(emp.nonTaxable ?? emp.annual?.nonTaxable ?? 0);
    const taxablePay = Math.floor(emp.taxablePay ?? emp.annual?.taxablePay ?? Math.max(0, gross - nonTaxable));

    const p = emp.annual?.pension ?? 0;
    const h = (emp.annual?.health ?? 0) + (emp.annual?.ltc ?? 0);
    const e = emp.annual?.employment ?? 0;
    const insuranceTotal = Math.floor(emp.insurance_total ?? emp.computed?.insuranceDeduction ?? (p + h + e));

    const incomeTax = Math.floor(emp.income_tax ?? emp.computed?.determinedTax ?? 0);
    const localTax = Math.floor(emp.local_tax ?? emp.computed?.determinedLocalTax ?? Math.floor(incomeTax * 0.1));
    const settlement = Math.floor(emp.settlement ?? emp.computed?.settlement ?? 0);
    const localSettlement = Math.floor(emp.computed?.localSettlement ?? Math.floor(settlement * 0.1));
    const netSettlement = settlement + localSettlement;

    const safeName = sanitizeEmployeeName(emp.employee_name);

    return {
      index: i + 1,
      uid: emp.uid,
      employee_name: safeName,
      resident_no: '',
      months_count: monthsCount,
      period_label: periodLabel,
      isPartialYear,
      gross_pay: gross,
      non_taxable: nonTaxable,
      taxable_pay: taxablePay,
      insurance_total: insuranceTotal,
      income_tax: incomeTax,
      local_tax: localTax,
      net_settlement: netSettlement,
      isTotal: false,
      성명: safeName,
      주민등록번호: '',
      근무월수: monthsCount,
      지급총액: gross,
      비과세: nonTaxable,
      과세소득: taxablePay,
      보험료: insuranceTotal,
      소득세: incomeTax,
      지방소득세: localTax,
      차감세액: netSettlement,
    };
  });

  // 합계행 계산 (개별 행의 정수 합산, 소수 없음)
  const sumGross = rows.reduce((acc, r) => acc + r.gross_pay, 0);
  const sumNonTaxable = rows.reduce((acc, r) => acc + r.non_taxable, 0);
  const sumTaxablePay = rows.reduce((acc, r) => acc + r.taxable_pay, 0);
  const sumInsurance = rows.reduce((acc, r) => acc + r.insurance_total, 0);
  const sumIncomeTax = rows.reduce((acc, r) => acc + r.income_tax, 0);
  const sumLocalTax = rows.reduce((acc, r) => acc + r.local_tax, 0);
  const sumNetSettlement = rows.reduce((acc, r) => acc + r.net_settlement, 0);

  const totalRow: StatementRow = {
    index: '합계',
    uid: 'TOTAL',
    employee_name: '합계',
    resident_no: '',
    months_count: '-',
    period_label: '-',
    isPartialYear: false,
    isTotal: true,
    gross_pay: sumGross,
    non_taxable: sumNonTaxable,
    taxable_pay: sumTaxablePay,
    insurance_total: sumInsurance,
    income_tax: sumIncomeTax,
    local_tax: sumLocalTax,
    net_settlement: sumNetSettlement,
    성명: '합계',
    주민등록번호: '',
    근무월수: '-',
    지급총액: sumGross,
    비과세: sumNonTaxable,
    과세소득: sumTaxablePay,
    보험료: sumInsurance,
    소득세: sumIncomeTax,
    지방소득세: sumLocalTax,
    차감세액: sumNetSettlement,
  };

  const allRows = [...rows, totalRow];

  const toCsvString = (): string => {
    const lines: string[] = ['\uFEFF'];
    if (!isVerified) {
      lines.push(`# ${NOTICE_STATEMENT_UNVERIFIED}`);
    }
    const headers = STATEMENT_STANDARD_COLUMNS.map((col) => escapeCsvCell(col.label)).join(',');
    lines.push(headers);

    for (const r of allRows) {
      const rowValues = [
        escapeCsvCell(r.index),
        escapeCsvCell(r.employee_name),
        '', // 주민등록번호 항상 공란
        escapeCsvCell(r.period_label),
        escapeCsvCell(r.gross_pay),
        escapeCsvCell(r.non_taxable),
        escapeCsvCell(r.taxable_pay),
        escapeCsvCell(r.insurance_total),
        escapeCsvCell(r.income_tax),
        escapeCsvCell(r.local_tax),
        escapeCsvCell(r.net_settlement),
      ];
      lines.push(rowValues.join(','));
    }
    return lines.join('\n');
  };

  return {
    layoutVerified: STATEMENT_LAYOUT_VERIFIED,
    verified: isVerified,
    notice,
    warningNote,
    columns: STATEMENT_STANDARD_COLUMNS,
    rows,
    totalRow,
    allRows,
    toCsvString,
  };
}
