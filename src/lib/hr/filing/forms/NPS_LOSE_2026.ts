import { LOSE_REASON_CODES } from '@/lib/hr/insurance/filingColumns';
import { FOUR_INSURE_SUBMIT_GUIDE } from './submitGuides';
import type { FilingFormDef } from './types';

export const NPS_LOSE_2026: FilingFormDef = {
  id: 'NPS_LOSE_2026',
  agency: 'NPS',
  kind: 'LOSE',
  validFromYear: 2026,
  validToYear: 2026,
  version: '2026.1',
  output: {
    type: 'xlsx',
    sheetName: '국민연금 자격상실신고서',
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
      key: 'lost_at',
      header: '상실일',
      type: 'date8',
      required: true,
      source: 'EVENT',
    },
    {
      key: 'reason_code',
      header: '상실사유코드',
      type: 'text',
      required: true,
      codeTable: Object.keys(LOSE_REASON_CODES),
      source: 'EVENT',
    },
  ],
  supplementFields: [],
  submit_guide: [...FOUR_INSURE_SUBMIT_GUIDE],
  source: 'INTERNAL_STANDARD',
  verified: false,
};
