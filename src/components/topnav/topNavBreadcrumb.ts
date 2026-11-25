import { isLocalInstallMode } from '@/lib/local/localMode';

/** Breadcrumb [module, sub] for TopNav by pathname + ?tab (moved verbatim from TopNav). */
export type SafeT = (key: string, fallback: string) => string;

export function getBreadcrumb(path: string, tab: string | null, safeT: SafeT): string[] {
  // 0. 경영 분석 & AI 거버넌스
  if (path.startsWith('/analytics/bi')) return [safeT('nav.mgmt', '경영'), safeT('nav.bi', 'Enterprise BI')];
  if (path.startsWith('/analytics')) return [safeT('nav.mgmt', '경영'), safeT('nav.analytics', '경영 종합 분석')];
  if (path.startsWith('/ai-governance')) return [safeT('nav.mgmt', '경영'), safeT('nav.ai_governance', 'AI 사용 관리')];

  // 1. 스마트 창고 & 재고
  if (path.startsWith('/warehouse')) {
    if (tab === 'transactions' || path.includes('/warehouse/transactions')) return [safeT('mod.warehouse', '스마트 창고 & 재고'), safeT('sub.warehouse.transactions', '입출고 내역')];
    if (tab === 'branch-transfer' || path.includes('/warehouse/branch-transfer')) return [safeT('mod.warehouse', '스마트 창고 & 재고'), safeT('sub.warehouse.transfer', '지점 간 재고이동')];
    if (tab === 'clients' || path.includes('/warehouse/clients')) return [safeT('mod.warehouse', '스마트 창고 & 재고'), safeT('sub.warehouse.clients', '거래처 관리')];
    if (path.includes('/warehouse/lists/master')) return [safeT('mod.warehouse', '스마트 창고 & 재고'), safeT('sub.warehouse.master', '통합 품목대장 마스터')];
    if (path.includes('/warehouse/shorts')) return [safeT('mod.warehouse', '스마트 창고 & 재고'), safeT('sub.warehouse.shorts', '재고 부족 리포트')];
    if (path.includes('/warehouse/serials')) return [safeT('mod.warehouse', '스마트 창고 & 재고'), safeT('sub.warehouse.serials', '시리얼 번호 추적')];
    if (path.includes('/warehouse/lists/')) return [safeT('mod.warehouse', '스마트 창고 & 재고'), safeT('sub.warehouse.detail', '개별 창고 상세')];
    return [safeT('mod.warehouse', '스마트 창고 & 재고'), safeT('sub.warehouse.dashboard', '재고 대시보드')];
  }

  // 2. 스마트 SCM & 물류
  if (path.startsWith('/scm') || path.startsWith('/orders')) {
    if (tab === 'estimates' || path.startsWith('/orders/estimates')) return [safeT('mod.scm', '스마트 SCM & 물류'), safeT('sub.scm.estimates', '견적서 관리')];
    if (tab === 'inbound' || path.startsWith('/orders/inbound')) return [safeT('mod.scm', '스마트 SCM & 물류'), safeT('sub.scm.inbound', '입고 및 검수')];
    if (tab === 'inventory-audit' || path.startsWith('/orders/inventory-audit')) return [safeT('mod.scm', '스마트 SCM & 물류'), safeT('sub.scm.audit', '재고 실사/조정')];
    if (tab === 'pipeline') return [safeT('mod.scm', '스마트 SCM & 물류'), safeT('sub.scm.pipeline', '통합 물류 파이프라인')];
    if (tab === 'shipments' || path.startsWith('/orders/shipments')) return [safeT('mod.scm', '스마트 SCM & 물류'), safeT('sub.scm.shipments', '출하 및 배송추적')];
    if (tab === 'returns' || path.startsWith('/orders/returns')) return [safeT('mod.scm', '스마트 SCM & 물류'), safeT('sub.scm.returns', '반품/회수 심사')];
    if (tab === 'quality-claims' || path.startsWith('/orders/quality-claims')) return [safeT('mod.scm', '스마트 SCM & 물류'), safeT('sub.scm.claims', '품질 하자 클레임')];
    if (path.startsWith('/orders/purchase-orders')) return [safeT('mod.scm', '스마트 SCM & 물류'), safeT('sub.scm.purchase_orders', '발주 관리')];
    if (path.startsWith('/orders/sales-orders')) return [safeT('mod.scm', '스마트 SCM & 물류'), safeT('sub.scm.sales_orders', '수주 관리')];
    if (path.startsWith('/orders/sales-contracts')) return [safeT('mod.scm', '스마트 SCM & 물류'), safeT('sub.scm.sales_contracts', '판매 계약 관리')];
    if (path.startsWith('/orders/quotations')) return [safeT('mod.scm', '스마트 SCM & 물류'), safeT('sub.scm.quotations', '견적 관리')];
    if (path.startsWith('/orders/approvals')) return [safeT('mod.scm', '스마트 SCM & 물류'), safeT('sub.scm.approvals', '발주 결재함')];
    if (path.startsWith('/orders/edi')) return [safeT('mod.scm', '스마트 SCM & 물류'), safeT('sub.scm.edi', 'EDI 문서 교환')];
    if (path.startsWith('/orders/imports')) return [safeT('mod.scm', '스마트 SCM & 물류'), safeT('sub.scm.imports', '수입 통관 관리')];
    if (path.startsWith('/orders/trade-docs/lc')) return [safeT('mod.scm', '스마트 SCM & 물류'), safeT('sub.scm.trade_lc', '신용장 관리')];
    if (path.startsWith('/orders/trade-docs')) return [safeT('mod.scm', '스마트 SCM & 물류'), safeT('sub.scm.trade_docs', '무역 서류')];
    if (path.includes('/orders/request')) return [safeT('mod.scm', '스마트 SCM & 물류'), safeT('sub.scm.purchase_request', '구매요청서')];
    return [safeT('mod.scm', '스마트 SCM & 물류'), safeT('sub.scm.dashboard', 'SCM 대시보드')];
  }

  // 3. MES 생산 & 다단계 BOM & 안전환경(EHS)
  if (path.startsWith('/ehs')) return [safeT('mod.production', 'MES 생산 & 다단계 BOM'), safeT('sub.production.ehs', 'EHS 안전·환경')];
  if (path.startsWith('/production')) {
    if (tab === 'bom' || tab === 'boms' || path.startsWith('/production/bom')) return [safeT('mod.production', 'MES 생산 & 다단계 BOM'), safeT('sub.production.bom', 'BOM 목록')];
    if (tab === 'orders' || tab === 'plans') return [safeT('mod.production', 'MES 생산 & 다단계 BOM'), safeT('sub.production.orders', '생산지시 현황')];
    if (tab === 'shadow-tracker' || path.includes('/production/shadow-tracker')) return [safeT('mod.production', 'MES 생산 & 다단계 BOM'), safeT('sub.production.shadow', '그림자 장부 검증')];
    if (path.startsWith('/production/mrp')) return [safeT('mod.production', 'MES 생산 & 다단계 BOM'), safeT('sub.production.mrp', 'MRP 자재소요계획')];
    if (path.startsWith('/production/mps')) return [safeT('mod.production', 'MES 생산 & 다단계 BOM'), safeT('sub.production.mps', 'MPS 주생산계획')];
    if (path.startsWith('/production/crp')) return [safeT('mod.production', 'MES 생산 & 다단계 BOM'), safeT('sub.production.crp', 'CRP 능력소요계획')];
    if (path.startsWith('/production/routing')) return [safeT('mod.production', 'MES 생산 & 다단계 BOM'), safeT('sub.production.routing', '공정 라우팅')];
    if (path.startsWith('/production/equipment')) return [safeT('mod.production', 'MES 생산 & 다단계 BOM'), safeT('sub.production.equipment', '설비 보전/OEE')];
    if (path.startsWith('/production/qc/certifications')) return [safeT('mod.production', 'MES 생산 & 다단계 BOM'), safeT('sub.production.certifications', '인증 관리')];
    if (path.startsWith('/production/qc')) return [safeT('mod.production', 'MES 생산 & 다단계 BOM'), safeT('sub.production.qc', '품질검사(QMS)')];
    if (path.startsWith('/production/costing')) return [safeT('mod.production', 'MES 생산 & 다단계 BOM'), safeT('sub.production.costing', '제조원가 분석')];
    if (path.startsWith('/production/forecast')) return [safeT('mod.production', 'MES 생산 & 다단계 BOM'), safeT('sub.production.forecast', '수요예측')];
    if (path.startsWith('/production/shifts')) return [safeT('mod.production', 'MES 생산 & 다단계 BOM'), safeT('sub.production.shifts', '교대근무 관리')];
    if (path.startsWith('/production/subcontract')) return [safeT('mod.production', 'MES 생산 & 다단계 BOM'), safeT('sub.production.subcontract', '외주 임가공 관리')];
    return [safeT('mod.production', 'MES 생산 & 다단계 BOM'), safeT('sub.production.dashboard', 'MES 생산 대시보드')];
  }

  // 4. 스마트 영업 & 수주 & A/S
  if (path.startsWith('/service')) return [safeT('mod.sales', '스마트 영업 & 수주'), safeT('sub.sales.service', 'A/S 사후관리')];
  if (path.startsWith('/sales')) {
    if (path.startsWith('/sales/samples')) return [safeT('mod.sales', '스마트 영업 & 수주'), safeT('sub.sales.samples', '샘플 요청 관리')];
    if (tab === 'orders' || tab === 'list') return [safeT('mod.sales', '스마트 영업 & 수주'), safeT('sub.sales.orders', '수주/발주 통합 관리')];
    if (tab === 'approvals') return [safeT('mod.sales', '스마트 영업 & 수주'), safeT('sub.sales.approvals', '발주 결재함')];
    if (tab === 'collections') return [safeT('mod.sales', '스마트 영업 & 수주'), safeT('sub.sales.collections', '수금 관리')];
    if (tab === 'crm') return [safeT('mod.sales', '스마트 영업 & 수주'), safeT('sub.sales.crm', 'CRM 영업기회')];
    if (tab === 'shipments') return [safeT('mod.sales', '스마트 영업 & 수주'), safeT('sub.sales.shipments', '출하 지시')];
    if (tab === 'portal') return [safeT('mod.sales', '스마트 영업 & 수주'), safeT('sub.sales.portal', '파트너 포털 관리')];
    return [safeT('mod.sales', '스마트 영업 & 수주'), safeT('sub.sales.dashboard', '영업 대시보드')];
  }

  // 5. 스마트 회계 & 세무
  if (path.startsWith('/finance')) {
    if (tab === 'expenses' || tab === 'calendar' || path.includes('/finance/expenses')) return [safeT('mod.finance', '스마트 회계 & 세무'), safeT('sub.finance.expenses', '지출 현황 (캘린더)')];
    if (tab === 'ledger' || path.includes('/finance/general-ledger')) return [safeT('mod.finance', '스마트 회계 & 세무'), safeT('sub.finance.ledger', '총계정원장 (장부)')];
    if (tab === 'journal' || path.includes('/finance/journal-entries')) return [safeT('mod.finance', '스마트 회계 & 세무'), safeT('sub.finance.journal', '일반전표 관리')];
    if (tab === 'tax' || path.includes('/finance/tax-finance')) return [safeT('mod.finance', '스마트 회계 & 세무'), safeT('sub.finance.tax', '금융/세무 통합관리')];
    if (path.includes('/finance/budget')) return [safeT('mod.finance', '스마트 회계 & 세무'), safeT('sub.finance.budget', '예산 관리')];
    if (path.includes('/finance/fixed-assets')) return [safeT('mod.finance', '스마트 회계 & 세무'), safeT('sub.finance.fixed_assets', '고정자산 대장')];
    if (path.includes('/finance/cards')) return [safeT('mod.finance', '스마트 회계 & 세무'), safeT('sub.finance.cards', '법인카드 관리')];
    if (path.includes('/finance/vat')) return [safeT('mod.finance', '스마트 회계 & 세무'), safeT('sub.finance.vat', '부가세 신고')];
    if (path.includes('/finance/bank')) return [safeT('mod.finance', '스마트 회계 & 세무'), safeT('sub.finance.bank', '계좌 조회')];
    if (path.includes('/finance/treasury')) return [safeT('mod.finance', '스마트 회계 & 세무'), safeT('sub.finance.treasury', '자금수지 대시보드')];
    if (path.includes('/finance/aging')) return [safeT('mod.finance', '스마트 회계 & 세무'), safeT('sub.finance.aging', '채권 연령 분석')];
    if (path.includes('/finance/year-close')) return [safeT('mod.finance', '스마트 회계 & 세무'), safeT('sub.finance.year_close', '결산 마감')];
    if (path.includes('/finance/analytics')) return [safeT('mod.finance', '스마트 회계 & 세무'), safeT('sub.finance.analytics', '재무 분석')];
    return [safeT('mod.finance', '스마트 회계 & 세무'), safeT('sub.finance.dashboard', '회계 대시보드')];
  }

  // 6. 인사 마스터 & 급여대장
  if (path.startsWith('/hr') || path.startsWith('/staff')) {
    if (tab === 'attendance') return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.attendance', '근태 기록')];
    if (tab === 'payroll') return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.payroll', '급여 명세')];
    if (tab === 'leave') return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.leave', '연차및휴가')];
    if (tab === 'staff' || path.startsWith('/staff')) return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.staff', '임직원권한')];
    if (path.includes('/hr/recruiting/logs')) return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.recruiting_logs', '감사 로그')];
    if (path.includes('/hr/recruiting')) return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.recruiting', '채용교육 컴플라이언스')];
    if (path.includes('/hr/my-leave')) return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('내 연차', '내 연차')];
    if (path.includes('/hr/contracts')) return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.contracts', '근로계약서')];
    if (path.includes('/hr/evaluation')) return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.evaluation', '인사 평가')];
    if (path.includes('/hr/mbo')) return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.mbo', 'MBO 성과관리')];
    if (path.includes('/hr/wbs-timesheet')) return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.wbs', 'WBS 타임시트')];
    if (path.includes('/hr/withholding')) return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.withholding', '원천징수')];
    if (path.includes('/hr/insurances')) return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.insurances', '4대 보험')];
    if (path.includes('/hr/year-end')) return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.year_end', '연말정산')];
    return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.dashboard', '인사 대시보드')];
  }

  // 7. 협업목록
  if (path.startsWith('/collaboration') || path.startsWith('/meetings')) {
    if (path.startsWith('/meetings')) return [safeT('nav.collaboration', '협업목록'), safeT('nav.meetings', '온라인 회의 (AI)')];
    if (path.startsWith('/collaboration/projects')) return [safeT('nav.collaboration', '협업목록'), safeT('sub.collaboration.projects', '프로젝트 관리')];
    if (path.startsWith('/collaboration/documents')) return [safeT('nav.collaboration', '협업목록'), safeT('sub.collaboration.documents', '문서함')];
    if (path.startsWith('/collaboration/assets')) return [safeT('nav.collaboration', '협업목록'), safeT('sub.collaboration.assets', '공용 자산')];
    if (path.startsWith('/collaboration/rental')) return [safeT('nav.collaboration', '협업목록'), safeT('sub.collaboration.rental', '렌탈 관리')];
    if (path.startsWith('/collaboration/helpdesk')) return [safeT('nav.collaboration', '협업목록'), safeT('sub.collaboration.helpdesk', '사내 헬프데스크')];
    if (tab === 'calendar') return [safeT('nav.collaboration', '협업목록'), safeT('sub.collaboration.calendar', '회사 달력')];
    if (tab === 'branches') return [safeT('nav.collaboration', '협업목록'), safeT('sub.collaboration.branches', '지점별 업무 현황')];
    return [safeT('nav.collaboration', '협업목록'), safeT('sub.collaboration.dashboard', '팀 협업 대시보드')];
  }

  // 8. 스마트 결재 라인
  if (path.startsWith('/approval')) return [safeT('mod.approval', '스마트 결재 라인'), safeT('sub.approval.dashboard', '스마트 결재 라인')];

  // 9. 공지 / 고객지원 / 시스템설정 / 구독결제
  if (path.startsWith('/board/notice')) return ['COBIL ERP', safeT('nav.notice', '공지사항')];
  if (path.startsWith('/system-notices')) return ['COBIL ERP', safeT('nav.system_notices', '시스템공지사항')];
  if (path.startsWith('/support')) return ['COBIL ERP', safeT('nav.support', '고객지원 / 문의')];
  if (path.startsWith('/manual')) return ['COBIL ERP', safeT('nav.manual', '사용자 매뉴얼')];
  if (isLocalInstallMode() && (path.startsWith('/billing') || path.startsWith('/settings/billing'))) return [safeT('local.license.title', '로컬 라이선스'), safeT('local.license.title', '로컬 라이선스')];
  if (path.startsWith('/billing') || path.startsWith('/settings/billing')) return [safeT('nav.billing', '구독 및 결제 관리'), safeT('nav.billing', '구독 및 결제 관리')];
  if (path.startsWith('/settings')) return [safeT('nav.settings', '시스템설정'), safeT('nav.settings', '시스템설정')];

  return ['COBIL ERP', safeT('nav.dashboard', '메인 대시보드')];
}
