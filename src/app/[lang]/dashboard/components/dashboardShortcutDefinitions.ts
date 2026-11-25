import type { DashboardShortcut } from './dashboardTypes'
import { isLocalInstallMode } from '@/lib/local/localMode'

const allDashboardShortcuts: DashboardShortcut[] = [
  { name: '대시보드 홈 / AI 검색', path: '/dashboard?tab=ai', desc: '메인 대시보드 홈 및 AI 검색', moduleId: 'core', keywords: ['홈', '메인', 'home', 'main'] },
  { name: '일정 / 캘린더', path: '/dashboard?tab=calendar', desc: '회사 일정 및 캘린더', moduleId: 'core', keywords: ['달력', '스케줄', '스케쥴', '일정', '약속', 'calendar', 'schedule'] },
  { name: '재고 대시보드', path: '/dashboard?tab=inventory', desc: '자재 총괄 현황 및 요약 대시보드', moduleId: 'core', keywords: ['재고', '수량', '자재현황', '현황판', '대시보드', '요약'] },
  { name: '스마트 회계 & 자금', path: '/finance', desc: '전표 분개 및 총계정원장', moduleId: 'finance', permissionKey: 'canViewFinance', keywords: ['돈', '장부', '회계', '자금', '지출', '매출', '재무', '금융', '전표', '원장'] },
  { name: '일반전표 관리', path: '/finance/journal-entries', desc: '회계 전표 입력 및 전표 내역 조회', moduleId: 'finance', permissionKey: 'canViewFinance', keywords: ['전표', '분개', '장부', '회계', '전표입력'] },
  { name: '총계정원장', path: '/finance/general-ledger', desc: '계정과목별 장부 확인 및 조회', moduleId: 'finance', permissionKey: 'canViewFinance', keywords: ['원장', '장부', '계정', '회계'] },
  { name: '금융/세무 통합관리', path: '/finance/tax-finance', desc: '세금계산서, 신용카드, 계좌 내역 연동', moduleId: 'finance', permissionKey: 'canViewFinance', keywords: ['세금', '카드', '계좌', '은행', '통장', '통합', '세무'] },
  { name: '영업 & 구매 사이클', path: '/sales', desc: '주문 및 수금/미수금 관리', moduleId: 'sales', permissionKey: 'canViewSales', keywords: ['영업', '구매', '발주', '수주', '주문', '납품', '판매'] },
  { name: '수금 관리', path: '/sales?tab=collections', desc: '거래처별 매출 수금 등록 및 미수금 현황', moduleId: 'sales', permissionKey: 'canViewSales', keywords: ['수금', '미수금', '수금액', '수금등록', '돈', '매출수금'] },
  { name: '수주/발주 등록', path: '/sales', desc: '신규 수주 및 발주 건 등록/신청', moduleId: 'sales', permissionKey: 'canViewSales', keywords: ['수주', '발주', '등록', '주문등록', '발주등록'] },
  { name: '주문서 현황', path: '/sales?tab=orders', desc: '영업 주문서 조회 및 진행 상태 확인', moduleId: 'sales', permissionKey: 'canViewSales', keywords: ['주문서', '현황', '주문현황', '오더', '조회'] },
  { name: '발주 결재함', path: '/sales?tab=approvals', desc: '직원이 신청한 구매 발주서 승인/반려', moduleId: 'sales', permissionKey: 'canViewSales', keywords: ['결재', '승인', '반려', '발주결재', '결재함'] },
  { name: 'MES 생산 & 다단계 BOM', path: '/production', desc: '자재 명세서 및 공정 제어', moduleId: 'production', permissionKey: 'canViewProduction', keywords: ['생산', '공정', 'BOM', '자재명세서', '제조'] },
  { name: 'BOM 목록', path: '/production?tab=boms', desc: '다단계 자재 명세서(Bill of Materials) 설정', moduleId: 'production', permissionKey: 'canViewProduction', keywords: ['BOM', '봄', '명세서', '자재명세서', '목록'] },
  { name: '생산지시 현황', path: '/production?tab=orders', desc: '공정 지시 등록 및 실시간 진행률 관리', moduleId: 'production', permissionKey: 'canViewProduction', keywords: ['지시', '생산지시', '현황', '공정지시'] },
  { name: '인사 & 급여 관리', path: '/hr', desc: '직원 급여 및 인사 정보 관리', moduleId: 'hr', permissionKey: 'canViewHR', keywords: ['인사', '급여', '월급', '직원', '사람', '인적'] },
  { name: '근태 기록', path: '/hr?tab=attendance', desc: '직원별 출퇴근 및 근무 시간 현황', moduleId: 'hr', permissionKey: 'canViewHR', keywords: ['출퇴근', '근태', '출근', '퇴근', '지각', '근무'] },
  { name: '급여 명세', path: '/hr?tab=payroll', desc: '매월 직원 급여 대장 작성 및 명세서 전송', moduleId: 'hr', permissionKey: 'canViewHR', keywords: ['급여', '명세서', '월급', '명세'] },
  { name: '연차및휴가', path: '/hr?tab=leave', desc: '연차/휴가 신청 및 부서별 연차 관리', moduleId: 'hr', permissionKey: 'canViewHR', keywords: ['휴가', '연차', '월차', '반차', '조퇴', '신청'] },
  { name: '임직원권한', path: '/hr?tab=staff', desc: '조직 내 임직원 인사카드 및 권한 설정', moduleId: 'hr', permissionKey: 'canViewHR', keywords: ['직원', '인사', '인사카드', '사원', '멤버'] },
  { name: '다목적 전자결재', path: '/approval', desc: '기안 상신 및 지점별 결재 처리', moduleId: 'approval', permissionKey: 'canViewApproval', keywords: ['결재', '결제', '전자결재', '기안', '상신', '사인', '도장'] },
  { name: '내 결재 문서', path: '/approval?tab=mine', desc: '내가 기안한 상신 문서 진행도 조회', moduleId: 'approval', permissionKey: 'canViewApproval', keywords: ['내결재', '기안문서', '상신문서', '진행'] },
  { name: '결재 대기함', path: '/approval?tab=pending', desc: '내가 승인해야 할 수신 문서 결재 처리', moduleId: 'approval', permissionKey: 'canViewApproval', keywords: ['대기함', '승인대기', '수신', '결재대기'] },
  { name: '창고 재고이동', path: '/warehouse/branch-transfer', desc: '창고 간 원부자재/상품 이동 이동표 작성', moduleId: 'core', permissionKey: 'canViewWarehouse', keywords: ['이동', '재고이동', '이동표', '창고이동', '자재이동'] },
  { name: '입출고 내역', path: '/warehouse/transactions', desc: '회사 내 전체 창고의 수불 내역 리스트 조회', moduleId: 'core', keywords: ['입출고', '수불', '내역', '히스토리', '자재내역', '기록'] },
  { name: '거래처 관리', path: '/warehouse/clients', desc: '영업/구매 거래처 마스터 정보', moduleId: 'core', keywords: ['거래처', '회사', '파트너', '고객', '처'] },
  { name: '구독 및 결제 관리', path: '/settings/billing', desc: '서비스 플랜 변경 및 결제 정보', moduleId: 'core', keywords: ['구독', '결제', '요금', '플랜', '돈', 'billing'] },
  { name: '회사 공지사항', path: '/board/notice', desc: '회사 소통 게시판 및 공지사항', moduleId: 'core', keywords: ['게시판', '공지', '공지사항', '글', '소통'] },
  { name: '시스템 도움말', path: '/manual', desc: '코빌 사용 설명서 및 PWA 가이드', moduleId: 'core', keywords: ['도움말', '매뉴얼', '설명서', '가이드', '사용법', 'manual'] },
  { name: '고객센터', path: '/support', desc: '1:1 문의 게시판 및 고객 문의 접수', moduleId: 'core', keywords: ['문의', '접수', '고객', '센터', '질문', 'support'] },
  { name: '시스템 공지', path: '/system-notices', desc: '전체 시스템 공지사항 조회', moduleId: 'core', keywords: ['공지', '시스템공지', '공지사항', '공고'] },
  { name: '시스템설정', path: '/settings', desc: '회사 정보 및 사용자 권한 설정', moduleId: 'core', keywords: ['설정', '환경', '옵션', '권한', '회사정보', 'settings'] },
  { name: '채용교육 컴플라이언스', path: '/hr/recruiting', desc: '채용, 교육 및 규정 준수 관리', moduleId: 'hr', keywords: ['채용', '교육', '컴플라이언스', '규정'] },
]

export const defaultDashboardShortcuts: DashboardShortcut[] = isLocalInstallMode()
  ? allDashboardShortcuts.filter((s) => !s.path.startsWith('/settings/billing') && s.path !== '/billing')
  : allDashboardShortcuts
