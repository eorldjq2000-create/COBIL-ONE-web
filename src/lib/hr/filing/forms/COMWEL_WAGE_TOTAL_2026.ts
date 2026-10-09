import { COMWEL_SUBMIT_GUIDE } from './submitGuides';
import type { FilingFormDef } from './types';

export const COMWEL_WAGE_TOTAL_2026: FilingFormDef = {
  id: 'COMWEL_WAGE_TOTAL_2026',
  agency: 'COMWEL',
  kind: 'WAGE_TOTAL',
  validFromYear: 2026,
  validToYear: 2026,
  version: '2026.1',
  output: {
    type: 'xlsx',
    sheetName: '보수총액신고서',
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
      key: 'period_year',
      header: '귀속연도',
      type: 'text',
      required: true,
      source: 'EVENT',
    },
    {
      key: 'annual_wage_total',
      header: '연간보수총액',
      type: 'amount',
      required: true,
      source: 'PAYROLL',
    },
    {
      key: 'months_worked',
      header: '근무월수',
      type: 'digits',
      required: true,
      source: 'PAYROLL',
    },
  ],
  supplementFields: [],
  submit_guide: [...COMWEL_SUBMIT_GUIDE],
  source: 'INTERNAL_STANDARD',
  verified: false,
};
