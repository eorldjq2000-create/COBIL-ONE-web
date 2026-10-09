import { COMWEL_SUBMIT_GUIDE } from './submitGuides';
import type { FilingFormDef } from './types';

export const COMWEL_DAILY_WORK_2026: FilingFormDef = {
  id: 'COMWEL_DAILY_WORK_2026',
  agency: 'COMWEL',
  kind: 'DAILY_WORK',
  validFromYear: 2026,
  validToYear: 2026,
  version: '2026.1',
  output: {
    type: 'xlsx',
    sheetName: '근로내용확인신고서',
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
      key: 'period_month',
      header: '근무월',
      type: 'text',
      required: true,
      source: 'EVENT',
    },
    {
      key: 'work_days',
      header: '근로일수',
      type: 'digits',
      required: true,
      source: 'SUPPLEMENT',
    },
    {
      key: 'work_hours',
      header: '근로시간',
      type: 'text',
      required: true,
      source: 'SUPPLEMENT',
    },
    {
      key: 'monthly_wage',
      header: '보수총액',
      type: 'amount',
      required: true,
      source: 'SUPPLEMENT',
    },
    {
      key: 'job_code',
      header: '직종부호',
      type: 'text',
      required: false,
      source: 'SUPPLEMENT',
    },
  ],
  supplementFields: ['work_days', 'work_hours', 'monthly_wage', 'job_code'],
  submit_guide: [...COMWEL_SUBMIT_GUIDE],
  source: 'INTERNAL_STANDARD',
  verified: false,
};
