import { isLocalInstallMode } from '@/lib/local/localMode';

export interface SearchItem {
  name: string
  path: string
  desc: string
  moduleId: string
  permissionKey?: string
  keywords: string[]
}

export const searchableShortcuts: SearchItem[] = [
  // Core & Warehouse
  { name: "대시보드 홈 / AI 검색", path: "/dashboard?tab=ai", desc: "메인 대시보드 홈 및 AI 검색", moduleId: "core", keywords: ["홈", "메인", "home", "main"] },
  { name: "일정 / 캘린더", path: "/dashboard?tab=calendar", desc: "회사 일정 및 캘린더", moduleId: "core", keywords: ["달력", "스케줄", "스케쥴", "일정", "약속", "calendar", "schedule"] },
  { name: "재고 대시보드", path: "/dashboard?tab=inventory", desc: "자재 총괄 현황 및 요약 대시보드", moduleId: "warehouse", permissionKey: "canViewWarehouse", keywords: ["재고", "수량", "자재현황", "현황판", "대시보드", "요약"] },
  { name: "전체 재고 목록", path: "/warehouse/lists/master", desc: "품목 마스터 및 전체 재고 현황 조회", moduleId: "warehouse", permissionKey: "canViewWarehouse", keywords: ["품목", "마스터", "목록", "재고목록", "자재"] },
  { name: "재고 부족 리포트", path: "/warehouse/shorts", desc: "안전재고 미달 품목 및 부족분 분석", moduleId: "warehouse", permissionKey: "canViewWarehouse", keywords: ["부족", "안전재고", "리포트", "자재부족"] },
  { name: "입출고 내역", path: "/warehouse/transactions", desc: "자재 입고, 출고, 재고 조정 수불 이력", moduleId: "warehouse", permissionKey: "canViewWarehouse", keywords: ["입고", "출고", "입출고", "수불", "이력", "조정"] },
  { name: "지점 간 재고이동", path: "/warehouse/branch-transfer", desc: "본사/지점 간 재고 이동 신청 및 승인", moduleId: "warehouse", permissionKey: "canViewWarehouse", keywords: ["이동", "지점", "이송", "재고이동", "본사"] },
  { name: "거래처 관리", path: "/warehouse/clients", desc: "매입처, 매출처 거래처 마스터 관리", moduleId: "warehouse", permissionKey: "canViewWarehouse", keywords: ["거래처", "매입처", "매출처", "공급사", "고객사"] },

  // SCM
  { name: "스마트 SCM 대시보드", path: "/scm", desc: "수발주, 물류, 입출고 종합 관제", moduleId: "scm", permissionKey: "canViewLogistics", keywords: ["scm", "물류", "수발주", "공급망"] },
  { name: "발주/매입 관리", path: "/orders/purchase-orders", desc: "구매 발주서 작성 및 매입 관리", moduleId: "scm", permissionKey: "canViewLogistics", keywords: ["발주", "매입", "구매", "발주서"] },
  { name: "수주/매출 관리", path: "/orders/sales-orders", desc: "고객 수주 접수 및 매출 처리", moduleId: "scm", permissionKey: "canViewLogistics", keywords: ["수주", "매출", "판매", "주문"] },
  { name: "견적서 관리", path: "/orders/estimates", desc: "견적서 작성 및 승인/발송 관리", moduleId: "scm", permissionKey: "canViewLogistics", keywords: ["견적", "견적서", "단가견적"] },
  { name: "입고 관리", path: "/orders/inbound", desc: "입고 검수 및 QR 마핑 입고 처리", moduleId: "scm", permissionKey: "canViewLogistics", keywords: ["입고", "검수", "QR", "입고처리"] },
  { name: "출고 관리", path: "/orders/shipments", desc: "출하 지시 및 배송/출고 관리", moduleId: "scm", permissionKey: "canViewLogistics", keywords: ["출고", "출하", "배송", "출하지시"] },
  { name: "재고 실사/감사", path: "/orders/inventory-audit", desc: "바코드 실사 및 실재고 오차 대사", moduleId: "scm", permissionKey: "canViewLogistics", keywords: ["실사", "감사", "바코드", "오차"] },

  // Production MES
  { name: "MES 생산 대시보드", path: "/production", desc: "생산 종합 진행률 및 라인 관제", moduleId: "production", permissionKey: "canViewProduction", keywords: ["생산", "MES", "라인", "공장"] },
  { name: "기준 생산 계획 (MPS)", path: "/production/mps", desc: "주간/월간 기준 생산 계획 수립", moduleId: "production", permissionKey: "canViewProduction", keywords: ["MPS", "생산계획", "기준계획"] },
  { name: "BOM 레시피 관리", path: "/production?tab=boms", desc: "다단계 자재 명세서(Bill of Materials) 설정", moduleId: "production", permissionKey: "canViewProduction", keywords: ["BOM", "봄", "명세서", "자재명세서", "레시피"] },
  { name: "자재소요량 (MRP)", path: "/production/mrp", desc: "BOM 기반 필요 자재 자동 계산 및 SCM 발주 연동", moduleId: "production", permissionKey: "canViewProduction", keywords: ["MRP", "자재소요량", "소요량계산"] },
  { name: "공정/라우팅 관리", path: "/production/routing", desc: "제조 공정 순서 및 라우팅 설정", moduleId: "production", permissionKey: "canViewProduction", keywords: ["공정", "라우팅", "순서", "제조공정"] },
  { name: "생산 지시서", path: "/production?tab=orders", desc: "작업 지시서 발행 및 공정 진행률 모니터링", moduleId: "production", permissionKey: "canViewProduction", keywords: ["지시", "생산지시", "작업지시", "진행률"] },

  // Sales
  { name: "스마트 영업 대시보드", path: "/sales", desc: "영업 실적, 수주 및 파이프라인 관제", moduleId: "sales", permissionKey: "canViewSales", keywords: ["영업", "수주", "실적", "파이프라인"] },
  { name: "견적 관리", path: "/orders/quotations", desc: "영업 견적서 발행 및 단가 승인", moduleId: "sales", permissionKey: "canViewSales", keywords: ["견적", "영업견적", "견적서"] },
  { name: "단가 계약", path: "/orders/sales-contracts", desc: "견적에서 전환한 거래처 단가 계약·만료 관리", moduleId: "sales", permissionKey: "canViewSales", keywords: ["계약", "단가계약", "만료"] },
  { name: "EDI 문서함", path: "/orders/edi", desc: "거래처 EDI 발주 수신 및 수주 초안 확정", moduleId: "sales", permissionKey: "canViewSales", keywords: ["EDI", "발주", "ASN"] },
  { name: "수주 등록", path: "/sales?tab=orders", desc: "신규 수주 건 등록 및 진행 상태 조회", moduleId: "sales", permissionKey: "canViewSales", keywords: ["수주", "수주등록", "주문"] },
  { name: "수금 관리 / 미수금 현황", path: "/sales?tab=collections", desc: "거래처별 매출 수금 등록 및 미수금 현황", moduleId: "sales", permissionKey: "canViewSales", keywords: ["수금", "미수금", "수금액", "수금등록", "돈", "매출수금"] },

  // Finance
  { name: "스마트 회계 대시보드", path: "/finance", desc: "자금 현황 및 재무 통합 대시보드", moduleId: "finance", permissionKey: "canViewFinance", keywords: ["돈", "장부", "회계", "자금", "지출", "매출", "재무", "금융"] },
  { name: "일반전표 관리", path: "/finance/journal-entries", desc: "회계 전표 입력 및 분개 장부 확인", moduleId: "finance", permissionKey: "canViewFinance", keywords: ["전표", "분개", "장부", "회계", "전표입력"] },
  { name: "총계정원장", path: "/finance/general-ledger", desc: "계정과목별 원장 및 잔액 조회", moduleId: "finance", permissionKey: "canViewFinance", keywords: ["원장", "총계정원장", "장부", "계정"] },
  { name: "은행 입출금 내역", path: "/finance/bank", desc: "엑셀 업로드로 입출금 내역 반영 및 대사", moduleId: "finance", permissionKey: "canViewFinance", keywords: ["통장", "계좌", "은행", "스크래핑", "입출금"] },
  { name: "세금계산서 발행대장", path: "/finance/tax-finance", desc: "세금계산서 발행 기록(국세청 전송은 외부 서비스)", moduleId: "finance", permissionKey: "canViewFinance", keywords: ["세금", "세금계산서", "발행", "국세청", "전자세금계산서"] },
  { name: "경비 청구 / 지출 캘린더", path: "/finance/expenses", desc: "임직원 경비 청구 및 지출 현황 캘린더", moduleId: "finance", permissionKey: "canViewFinance", keywords: ["경비", "지출", "캘린더", "영수증", "청구"] },
  { name: "법인카드 관리", path: "/finance/cards", desc: "법인카드 사용 내역 및 한도 관리", moduleId: "finance", permissionKey: "canViewFinance", keywords: ["카드", "법인카드", "사용내역", "한도"] },
  { name: "예산 관리", path: "/finance/budget", desc: "부서/프로젝트별 예산 편성 및 통제", moduleId: "finance", permissionKey: "canViewFinance", keywords: ["예산", "예산관리", "편성", "통제"] },
  { name: "채권/채무 연체분석 (Aging)", path: "/finance/aging", desc: "AR/AP 연체 현황 및 Aging 리포트", moduleId: "finance", permissionKey: "canViewFinance", keywords: ["채권", "채무", "연체", "aging", "에이징"] },

  // HR
  { name: "인사 & 급여 대시보드", path: "/hr", desc: "임직원 현황 및 근태/급여 관리", moduleId: "hr", permissionKey: "canViewHR", keywords: ["인사", "급여", "월급", "직원", "사람", "인적"] },
  { name: "근태 기록", path: "/hr?tab=attendance", desc: "직원별 출퇴근 및 근무 시간 현황", moduleId: "hr", permissionKey: "canViewHR", keywords: ["출퇴근", "근태", "출근", "퇴근", "지각", "근무"] },
  { name: "급여 대장", path: "/hr?tab=payroll", desc: "급여 명세서 생성 및 지급 대장", moduleId: "hr", permissionKey: "canViewHR", keywords: ["급여", "급여대장", "명세서", "월급"] },
  { name: "휴가/연차 신청", path: "/hr?tab=leave", desc: "연차/휴가 신청 및 승인 관리", moduleId: "hr", permissionKey: "canViewHR", keywords: ["휴가", "연차", "월차", "반차", "신청"] },
  { name: "임직원 권한/조직", path: "/hr?tab=staff", desc: "조직도 및 직급/직무 권한 설정", moduleId: "hr", permissionKey: "canViewHR", keywords: ["조직도", "직급", "권한", "임직원", "스태프"] },
  { name: "전자 근로계약서", path: "/hr/contracts", desc: "모바일 전자 서명 기반 근로계약서", moduleId: "hr", permissionKey: "canViewHR", keywords: ["계약서", "근로계약서", "서명", "전자계약"] },

  // Approval & System Settings
  { name: "전자결재 문서함", path: "/approval", desc: "기안 문서 작성 및 결재 승인/반려", moduleId: "approval", permissionKey: "canViewApproval", keywords: ["결재", "전자결재", "기안", "승인", "반려", "문서함"] },
  { name: "엔터프라이즈 결재선", path: "/approval/enterprise", desc: "다단계 직급 기반 스마트 결재선 설정", moduleId: "approval", permissionKey: "canViewApproval", keywords: ["결재선", "전결", "전결규정", "스마트결재"] },
  { name: "시스템 환경 설정", path: "/settings", desc: "회사 정보 및 시스템 설정", moduleId: "core", keywords: ["설정", "환경", "옵션", "회사정보", "settings"] },
  ...(isLocalInstallMode() ? [] : [{ name: "구독 & 결제 관리", path: "/settings/billing", desc: "플랜 변경 및 결제 수단 관리", moduleId: "core", keywords: ["구독", "결제", "플랜", "요금", "빌링"] }]),
]
