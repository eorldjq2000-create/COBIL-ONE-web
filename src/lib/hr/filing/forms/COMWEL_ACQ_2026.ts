import { ACQUIRE_REASON_CODES } from '@/lib/hr/insurance/filingColumns';
import { COMWEL_SUBMIT_GUIDE } from './submitGuides';
import type { FilingFormDef } from './types';

export const COMWEL_ACQ_2026: FilingFormDef = {
  id: 'COMWEL_ACQ_2026',
  agency: 'COMWEL',
  kind: 'ACQ',
  validFromYear: 2026,
  validToYear: 2026,
  version: '2026.1',
  output: {
    type: 'xlsx',
    sheetName: '고용산재보험 자격취득신고서',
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
      header: '월평균보수',
      type: 'amount',
      required: false,
      source: 'PAYROLL',
    },
    {
      key: 'reason_code',
      header: '직종부호',
      type: 'text',
      required: false,
      codeTable: Object.keys(ACQUIRE_REASON_CODES),
      source: 'EVENT',
    },
  ],
  supplementFields: [],
  submit_guide: [...COMWEL_SUBMIT_GUIDE],
  source: 'INTERNAL_STANDARD',
  verified: false,
};
