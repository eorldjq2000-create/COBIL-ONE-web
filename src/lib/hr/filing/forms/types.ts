/**
 * 4대보험·원천세 신고 서식 정의 타입 (§3-3)
 */

export type FilingKind =
  | 'ACQ'
  | 'LOSE'
  | 'WAGE_TOTAL'
  | 'DAILY_WORK'
  | 'WITHHOLDING_STATEMENT';

export type FilingAgency = 'COMWEL' | 'NPS' | 'NHIS' | 'NTS';

export type FilingColumnType = 'text' | 'digits' | 'date8' | 'amount';

export type FilingColumnSource =
  | 'EMPLOYEE'
  | 'EVENT'
  | 'PROFILE'
  | 'PAYROLL'
  | 'YEAR_END'
  | 'SUPPLEMENT'
  | 'RRN';

export interface FilingColumnDef {
  key: string;
  header: string;
  type: FilingColumnType;
  required: boolean;
  bytes?: number;
  codeTable?: string[];
  source: FilingColumnSource;
}

export type FilingFormOutput =
  | { type: 'xlsx'; sheetName: string; headerRows: number }
  | {
      type: 'fixed';
      encoding: 'EUC-KR' | 'UTF-8';
      recordLength: number;
      lineEnd: 'CRLF' | 'LF';
    };

export interface FilingEvidence {
  batch_id: string;
  company_kind: 'SELF' | 'PILOT';
  submitted_on: string;
  agency_result: 'NO_ERROR';
  checked_by: string;
}

export interface FilingFormDef {
  id: string;
  agency: FilingAgency;
  kind: FilingKind;
  validFromYear: number;
  validToYear: number;
  version: string;
  output: FilingFormOutput;
  columns: FilingColumnDef[];
  supplementFields: string[];
  submit_guide: string[];
  source: 'INTERNAL_STANDARD' | 'OFFICIAL_SAMPLE';
  verified: boolean;
  evidence?: FilingEvidence;
}
