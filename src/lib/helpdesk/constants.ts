import { HelpdeskCategory, HelpdeskFaq, HelpdeskPriority, HelpdeskStatus } from './types';

export const CATEGORY_LABELS: Record<HelpdeskCategory, string> = {
  IT_EQUIPMENT: 'IT 장비/PC',
  SOFTWARE: '소프트웨어/계정',
  FACILITY: '시설/총무',
  HR: '인사/노무',
  GENERAL: '일반 문의',
};

export const PRIORITY_LABELS: Record<HelpdeskPriority, string> = {
  LOW: '낮음',
  NORMAL: '보통',
  HIGH: '높음',
  URGENT: '긴급',
};

export const STATUS_LABELS: Record<HelpdeskStatus, string> = {
  OPEN: '접수',
  ASSIGNED: '배정됨',
  IN_PROGRESS: '처리중',
  RESOLVED: '해결완료',
  CLOSED: '종결',
  REOPENED: '재오픈',
  CANCELLED: '취소됨',
};

export const DEFAULT_SLA_HOURS: Record<HelpdeskPriority, number> = {
  URGENT: 4,
  HIGH: 8,
  NORMAL: 24,
  LOW: 40,
};

export const DEFAULT_FAQS: Omit<HelpdeskFaq, 'id'>[] = [
  {
    category: 'IT_EQUIPMENT',
    question: '사내 모니터 또는 키보드 교체는 어떻게 신청하나요?',
    answer: '사내 헬프데스크에서 [IT 장비/PC] 분류를 선택하고 장비 시리얼 또는 사번과 함께 신청해 주세요.',
    order: 1,
  },
  {
    category: 'SOFTWARE',
    question: '사내 슬랙/메일 계정 비밀번호를 분실했습니다.',
    answer: 'IT 관리자에게 [소프트웨어/계정] 분류로 긴급 티켓을 등록하면 본인 확인 후 초기화 링크를 발송합니다.',
    order: 2,
  },
  {
    category: 'FACILITY',
    question: '회의실 프로젝터 및 냉난방기 오작동 시 조치 방법',
    answer: '[시설/총무] 카테고리로 회의실 번호와 증상을 남겨주시면 총무팀 담당자가 즉시 방문 점검합니다.',
    order: 3,
  },
  {
    category: 'HR',
    question: '재직증명서 발급은 어디서 하나요?',
    answer: '인사 시스템의 증명서 발급 메뉴를 이용하시거나, 헬프데스크 [인사/노무]로 요청하시면 전자문서로 교부됩니다.',
    order: 4,
  },
];
