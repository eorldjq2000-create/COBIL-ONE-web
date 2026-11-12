// src/server/modules/catalog.ts
// W4 묶음 단위 기능 모듈 카탈로그 (PGR24-WL4)

export type W4ModuleId =
  | 'C'
  | 'I'
  | 'S'
  | 'P'
  | 'L'
  | 'T'
  | 'N'
  | 'Q'
  | 'F'
  | 'H'
  | 'A'
  | 'G'
  | 'U'
  | 'B'
  | 'D'
  | 'Z'
  | 'X'
  | 'AD';

export interface W4ModuleDefinition {
  id: W4ModuleId;
  key: string;
  name: string;
  description: string;
  required?: boolean;
  defaultEnabled: boolean;
}

export const W4_MODULES: Record<W4ModuleId, W4ModuleDefinition> = {
  C: {
    id: 'C',
    key: 'core',
    name: '공통 인증·회사/지점·셸',
    description: '시스템 기본 인증, 테넌트 관리 및 공통 셸 (항상 켜짐)',
    required: true,
    defaultEnabled: true,
  },
  I: {
    id: 'I',
    key: 'inventory',
    name: '마스터·재고·입고/실사',
    description: '품목 마스터, 재고 수불, 입고 검수 및 재고 실사',
    defaultEnabled: false,
  },
  S: {
    id: 'S',
    key: 'sales',
    name: '영업·CRM·견적/수주/반품',
    description: '영업 기회, 거래처 관리, 견적서, 수주 및 반품 관리',
    defaultEnabled: false,
  },
  P: {
    id: 'P',
    key: 'procurement',
    name: '구매요청·RFQ·발주',
    description: '구매 요청, 견적 의뢰(RFQ), 공급업체 견적 및 발주 관리',
    defaultEnabled: false,
  },
  L: {
    id: 'L',
    key: 'logistics',
    name: '출하·물류·기사',
    description: '출하 지시, 택배/화물 연계 및 배송 기사 관제',
    defaultEnabled: false,
  },
  T: {
    id: 'T',
    key: 'trade',
    name: '무역·수입·EDI',
    description: '수입 통관, B/L, L/C 무역 서류 및 EDI 연동',
    defaultEnabled: false,
  },
  N: {
    id: 'N',
    key: 'production',
    name: '생산·계획·설비·원가',
    description: '생산 계획(MPS/MRP), 작업지시, BOM, 공정, 설비 및 제조 원가',
    defaultEnabled: false,
  },
  Q: {
    id: 'Q',
    key: 'quality',
    name: '품질·A/S·환경안전',
    description: '수입/공정 검사, 클레임, 성적서, A/S 서비스 및 EHS 안전',
    defaultEnabled: false,
  },
  F: {
    id: 'F',
    key: 'finance',
    name: '회계·세무·은행·예산',
    description: '전표 분개, 총계정원장, 세금계산서, 부가세, 은행대사 및 예산',
    defaultEnabled: false,
  },
  H: {
    id: 'H',
    key: 'hr',
    name: '인사·급여·채용',
    description: '사원 관리, 근태 관리, 급여 정산, 4대보험 및 채용 관리',
    defaultEnabled: false,
  },
  A: {
    id: 'A',
    key: 'approval',
    name: '전자결재',
    description: '결재선 설정, 문서 기안, 승인/반려 및 전결 규정 처리',
    defaultEnabled: false,
  },
  G: {
    id: 'G',
    key: 'groupware',
    name: '그룹웨어·프로젝트·렌탈',
    description: '공지사항, 일정 관리, 문서함, 프로젝트 WBS 및 렌탈 자산',
    defaultEnabled: false,
  },
  U: {
    id: 'U',
    key: 'portal',
    name: '고객/거래처 포털',
    description: '외부 고객사/협력사용 전용 발주, 주문 및 원장 조회 포털',
    defaultEnabled: false,
  },
  B: {
    id: 'B',
    key: 'billing',
    name: '정기결제·구독·좌석·토큰',
    description: '플랫폼 정기 결제, 플랜 구독, 라이선스 좌석 및 AI 토큰',
    defaultEnabled: true,
  },
  D: {
    id: 'D',
    key: 'dashboard',
    name: '대시보드·BI·경영리포트',
    description: '경영 종합 분석, 대시보드 KPI 및 BI 차트',
    defaultEnabled: false,
  },
  Z: {
    id: 'Z',
    key: 'settings',
    name: '설정·감사·보존·지원',
    description: '회사 환경설정, 접근/감사 로그, 데이터 보존 및 고객지원',
    defaultEnabled: true,
  },
  X: {
    id: 'X',
    key: 'shared',
    name: '공유 어댑터·옛 실행기 정리',
    description: '시스템 인프라 공유 계층',
    defaultEnabled: true,
  },
  AD: {
    id: 'AD',
    key: 'admin',
    name: '관리자 앱 전환',
    description: '운영자 전용 플랫폼 관리자 콘솔',
    defaultEnabled: true,
  },
};

export const ALL_W4_MODULE_IDS: W4ModuleId[] = Object.keys(W4_MODULES) as W4ModuleId[];

export const ALWAYS_ON_W4_MODULE_IDS: readonly W4ModuleId[] = ['C', 'B', 'Z', 'X', 'AD'];

/**
 * W4 모듈 기본값(늘 켜짐 C·B·Z·X·AD 만 true, 판매 모듈은 결제로 켜진다)
 */
export function getDefaultModuleFlags(): Record<W4ModuleId, boolean> {
  const flags: Partial<Record<W4ModuleId, boolean>> = {};
  for (const id of ALL_W4_MODULE_IDS) {
    flags[id] = W4_MODULES[id].defaultEnabled;
  }
  return flags as Record<W4ModuleId, boolean>;
}

/**
 * 전달받은 문자열이 유효한 W4 모듈 ID인지 확인합니다.
 */
export function isKnownModule(id: string): id is W4ModuleId {
  const upper = id.toUpperCase();
  return upper in W4_MODULES;
}

/**
 * 대소문자 무관하게 W4ModuleId로 정규화합니다.
 */
export function normalizeModuleId(id: string): W4ModuleId | null {
  const upper = id.toUpperCase();
  return isKnownModule(upper) ? upper : null;
}
