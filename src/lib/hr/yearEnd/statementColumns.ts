/**
 * 2026 귀속 지급명세서 표준 열 정의, 타입 및 메타데이터
 *
 * [설계 결정 T4]
 * 국세청 공식 서식 열 순서가 공식 확인되기 전까지 임의로 만들지 않고
 * 내부 표준 열로 내보내며 layoutVerified: false 라벨을 부여한다.
 */

export const STATEMENT_LAYOUT_VERIFIED = false as const;

export const UNVERIFIED_DISCLAIMER = '세무사 검증 전 참고용 — 신고에 사용 금지';
export const NOTICE_STATEMENT_UNVERIFIED =
  '세무사 검증 전 참고용 — 신고에 사용 금지 (layoutVerified: false)';

export interface StatementColumn {
  readonly id: string;
  readonly label: string;
  readonly align?: 'left' | 'center' | 'right';
  readonly isAmount?: boolean;
  readonly required?: boolean;
}

export interface StatementEmployeeInput {
  uid: string;
  employee_name: string;
  monthsCount?: number;
  months?: string[];
  annual?: {
    gross?: number;
    nonTaxable?: number;
    taxablePay?: number;
    pension?: number;
    health?: number;
    ltc?: number;
    employment?: number;
    incomeTaxPaid?: number;
    localTaxPaid?: number;
  };
  computed?: {
    determinedTax?: number;
    determinedLocalTax?: number;
    settlement?: number;
    localSettlement?: number;
    insuranceDeduction?: number;
  };
  gross?: number;
  nonTaxable?: number;
  taxablePay?: number;
  insurance_total?: number;
  income_tax?: number;
  local_tax?: number;
  settlement?: number;
  [key: string]: unknown;
}

export interface StatementRow {
  readonly index: number | string;
  readonly uid: string;
  readonly employee_name: string;
  readonly resident_no: '';
  readonly months_count: number | string;
  readonly period_label: string;
  readonly isPartialYear: boolean;
  readonly gross_pay: number;
  readonly non_taxable: number;
  readonly taxable_pay: number;
  readonly insurance_total: number;
  readonly income_tax: number;
  readonly local_tax: number;
  readonly net_settlement: number;
  readonly isTotal: boolean;

  // 한국어 필드 매핑
  readonly 성명: string;
  readonly 주민등록번호: '';
  readonly 근무월수: number | string;
  readonly 지급총액: number;
  readonly 비과세: number;
  readonly 과세소득: number;
  readonly 보험료: number;
  readonly 소득세: number;
  readonly 지방소득세: number;
  readonly 차감세액: number;
}

export interface StatementTableResult {
  readonly layoutVerified: false;
  readonly verified: boolean;
  readonly notice: string;
  readonly warningNote: string;
  readonly columns: readonly StatementColumn[];
  readonly rows: readonly StatementRow[];
  readonly totalRow: StatementRow;
  readonly allRows: readonly StatementRow[];
  readonly toCsvString: () => string;
}

export function escapeCsvCell(val: unknown): string {
  if (val === null || val === undefined) return '';
  let str = String(val);
  // CSV formula injection 방지: =, +, -, @ 로 시작하면 앞에 ' 를 붙여 스프레드시트 수식 실행 차단
  if (/^[=+@-]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export const STATEMENT_STANDARD_COLUMNS: readonly StatementColumn[] = [
  { id: 'index', label: '연번', align: 'center' },
  { id: 'employee_name', label: '성명', align: 'left', required: true },
  { id: 'resident_no', label: '주민등록번호', align: 'center', required: true },
  { id: 'period_label', label: '근무월수', align: 'center' },
  { id: 'gross_pay', label: '지급총액', align: 'right', isAmount: true, required: true },
  { id: 'non_taxable', label: '비과세', align: 'right', isAmount: true, required: true },
  { id: 'taxable_pay', label: '과세소득', align: 'right', isAmount: true },
  { id: 'insurance_total', label: '보험료', align: 'right', isAmount: true, required: true },
  { id: 'income_tax', label: '소득세', align: 'right', isAmount: true, required: true },
  { id: 'local_tax', label: '지방소득세', align: 'right', isAmount: true, required: true },
  { id: 'net_settlement', label: '차감세액', align: 'right', isAmount: true },
] as const;
