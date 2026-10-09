import { ACQUIRE_REASON_CODES } from '@/lib/hr/insurance/filingColumns';
import { FOUR_INSURE_SUBMIT_GUIDE } from './submitGuides';
import type { FilingFormDef } from './types';

export const NHIS_ACQ_2026: FilingFormDef = {
  id: 'NHIS_ACQ_2026',
  agency: 'NHIS',
  kind: 'ACQ',
  validFromYear: 2026,
  validToYear: 2026,
  version: '2026.1',
  output: {
    type: 'xlsx',
    sheetName: '건강보험 자격취득신고서',
    headerRows: 1,
  },
  columns: [
    {
      key: 'employee_name',
      header: '성명',
      type: 'text',
      required: true,
      source: 'EMPLOYEE',
    },
    {
      key: 'resident_no',
      header: '주민등록번호',
      type: 'text',
      required: true,
      source: 'RRN',
    },
    {
      key: 'acquired_at',
      header: '취득일',
      type: 'date8',
      required: false,
      source: 'EVENT',
    },
    {
      key: 'standard_monthly_income',
      header: '보수월액',
      type: 'amount',
      required: false,
      source: 'PAYROLL',
    },
    {
      key: 'reason_code',
      header: '취득부호',
      type: 'text',
      required: false,
      codeTable: Object.keys(ACQUIRE_REASON_CODES),
      source: 'EVENT',
    },
  ],
  supplementFields: [],
  submit_guide: [...FOUR_INSURE_SUBMIT_GUIDE],
  source: 'INTERNAL_STANDARD',
  verified: false,
};
