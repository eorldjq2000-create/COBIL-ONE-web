export interface FormItem {
  id: string;
  title: string;
  doc_type: string;
  desc?: string;
  default_approval_line?: any[];
  fields?: any[];
  is_active?: boolean;
  iconName?: string;
}

export const DEFAULT_FORMS: FormItem[] = [
  { id: 'leave', title: '휴가신청서', doc_type: '휴가신청서', desc: '연차, 반차, 특별휴가 등 근태 관련 신청 기안서', is_active: true },
  { id: 'expense', title: '지출결의서', doc_type: '지출결의서', desc: '개인경비, 법인카드 청구 및 품의서', is_active: true },
  { id: 'general', title: '일반기안서', doc_type: '기안서', desc: '자유 양식의 다목적 업무 상신서', is_active: true },
  { id: 'contract', title: '계약품의서', doc_type: '계약승인요청', desc: '외부 업체 계약 체결 전 사전 승인 요청', is_active: false }
];
