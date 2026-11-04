/**
 * 국세청 원천징수이행상황신고서 (별지 제1호 서식)
 * 기획재정부령 제973호 (개정일: 2024-03-22, 시행일: 2024-03-22)
 * ADM-F7 법정 서식 및 요율 버전 관리 대상
 */

export const WITHHOLDING_FORM_METADATA = {
  formId: 'NTS-WHT-FORM-01',
  formTitle: '원천징수이행상황신고서 (별지 제1호 서식)',
  revision: '기획재정부령 제973호',
  effectiveDate: '2024-03-22',
  version: '2024.1',
} as const;

export interface WithholdingFormCodeInfo {
  code: string;
  category: 'EARNED' | 'RETIREMENT' | 'BUSINESS' | 'OTHER' | 'TOTAL';
  name: string;
  description: string;
  isSupported: boolean;
}

export const WITHHOLDING_CODES: Record<string, WithholdingFormCodeInfo> = {
  A01: {
    code: 'A01',
    category: 'EARNED',
    name: '근로소득(간이세액)',
    description: '일반 근로자의 매월 급여 원천징수(간이세액표 적용분)',
    isSupported: true,
  },
  A02: {
    code: 'A02',
    category: 'EARNED',
    name: '근로소득(중도퇴사)',
    description: '해당 월 중 중도퇴사 정산분',
    isSupported: true,
  },
  A04: {
    code: 'A04',
    category: 'EARNED',
    name: '근로소득(일용근로)',
    description: '일용직 및 단기 알바 근로소득 원천징수',
    isSupported: true,
  },
  A20: {
    code: 'A20',
    category: 'RETIREMENT',
    name: '퇴직소득',
    description: '퇴직금 지급에 따른 퇴직소득세 원천징수',
    isSupported: true,
  },
  A25: {
    code: 'A25',
    category: 'BUSINESS',
    name: '사업소득(매월징수)',
    description: '3.3% 프리랜서 용역비 지급에 따른 사업소득세 원천징수',
    isSupported: true,
  },
  A40: {
    code: 'A40',
    category: 'OTHER',
    name: '기타소득(매월징수)',
    description: '강사료, 자문료 등 기타소득 원천징수 (향후 확장 예정)',
    isSupported: false,
  },
} as const;
