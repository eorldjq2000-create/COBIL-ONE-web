/** Breadcrumb [module, sub] for TopNav by pathname + ?tab (moved verbatim from TopNav). */
export type SafeT = (key: string, fallback: string) => string;

export function getBreadcrumb(path: string, tab: string | null, safeT: SafeT): string[] {
  // 1. 스마트 창고 & 재고
  if (path.startsWith('/warehouse')) {
    if (tab === 'transactions' || path.includes('/warehouse/transactions')) return [safeT('mod.warehouse', '스마트 창고 & 재고'), safeT('sub.warehouse.transactions', '입출고 내역')];
    if (tab === 'branch-transfer' || path.includes('/warehouse/branch-transfer')) return [safeT('mod.warehouse', '스마트 창고 & 재고'), safeT('sub.warehouse.transfer', '지점 간 재고이동')];
    if (tab === 'clients' || path.includes('/warehouse/clients')) return [safeT('mod.warehouse', '스마트 창고 & 재고'), safeT('sub.warehouse.clients', '거래처 관리')];
    if (path.includes('/warehouse/lists/master')) return [safeT('mod.warehouse', '스마트 창고 & 재고'), safeT('sub.warehouse.master', '통합 품목대장 마스터')];
    if (path.includes('/warehouse/shorts')) return [safeT('mod.warehouse', '스마트 창고 & 재고'), safeT('sub.warehouse.shorts', '재고 부족 리포트')];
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
    if (path.startsWith('/orders/trade-docs/lc')) return [safeT('mod.scm', '스마트 SCM & 물류'), safeT('sub.scm.trade_lc', '신용장 관리')];
    if (path.startsWith('/orders/trade-docs')) return [safeT('mod.scm', '스마트 SCM & 물류'), safeT('sub.scm.trade_docs', '무역 서류')];
    if (path.includes('/orders/request')) return [safeT('mod.scm', '스마트 SCM & 물류'), safeT('sub.scm.purchase_request', '구매요청서')];
    return [safeT('mod.scm', '스마트 SCM & 물류'), safeT('sub.scm.dashboard', 'SCM 대시보드')];
  }

  // 3. MES 생산 & 다단계 BOM
  if (path.startsWith('/production')) {
    if (tab === 'bom' || tab === 'boms') return [safeT('mod.production', 'MES 생산 & 다단계 BOM'), safeT('sub.production.bom', 'BOM 목록')];
    if (tab === 'orders' || tab === 'plans') return [safeT('mod.production', 'MES 생산 & 다단계 BOM'), safeT('sub.production.orders', '생산지시 현황')];
    if (tab === 'shadow-tracker' || path.includes('/production/shadow-tracker')) return [safeT('mod.production', 'MES 생산 & 다단계 BOM'), safeT('sub.production.shadow', '그림자 장부 검증')];
    return [safeT('mod.production', 'MES 생산 & 다단계 BOM'), safeT('sub.production.dashboard', 'MES 생산 대시보드')];
  }

  // 4. 스마트 영업 & 수주
  if (path.startsWith('/sales')) {
    if (tab === 'orders' || tab === 'list') return [safeT('mod.sales', '스마트 영업 & 수주'), safeT('sub.sales.orders', '수주/발주 통합 관리')];
    if (tab === 'approvals') return [safeT('mod.sales', '스마트 영업 & 수주'), safeT('sub.sales.approvals', '발주 결재함')];
    if (tab === 'collections') return [safeT('mod.sales', '스마트 영업 & 수주'), safeT('sub.sales.collections', '수금 관리')];
    return [safeT('mod.sales', '스마트 영업 & 수주'), safeT('sub.sales.dashboard', '영업 대시보드')];
  }

  // 5. 스마트 회계 & 세무
  if (path.startsWith('/finance')) {
    if (tab === 'expenses' || tab === 'calendar') return [safeT('mod.finance', '스마트 회계 & 세무'), safeT('sub.finance.expenses', '지출 현황 (캘린더)')];
    if (tab === 'ledger' || path.includes('/finance/general-ledger')) return [safeT('mod.finance', '스마트 회계 & 세무'), safeT('sub.finance.ledger', '총계정원장 (장부)')];
    if (tab === 'journal' || path.includes('/finance/journal-entries')) return [safeT('mod.finance', '스마트 회계 & 세무'), safeT('sub.finance.journal', '일반전표 관리')];
    if (tab === 'tax' || path.includes('/finance/tax-finance')) return [safeT('mod.finance', '스마트 회계 & 세무'), safeT('sub.finance.tax', '금융/세무 통합관리')];
    if (path.includes('/finance/budget')) return [safeT('mod.finance', '스마트 회계 & 세무'), safeT('sub.finance.budget', '예산 관리')];
    if (path.includes('/finance/fixed-assets')) return [safeT('mod.finance', '스마트 회계 & 세무'), safeT('sub.finance.fixed_assets', '고정자산 대장')];
    if (path.includes('/finance/cards')) return [safeT('mod.finance', '스마트 회계 & 세무'), safeT('sub.finance.cards', '법인카드 관리')];
    if (path.includes('/finance/vat')) return [safeT('mod.finance', '스마트 회계 & 세무'), safeT('sub.finance.vat', '부가세 신고')];
    return [safeT('mod.finance', '스마트 회계 & 세무'), safeT('sub.finance.dashboard', '회계 대시보드')];
  }

  // 6. 인사 마스터 & 급여대장
  if (path.startsWith('/hr')) {
    if (tab === 'attendance') return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.attendance', '근태 기록')];
    if (tab === 'payroll') return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.payroll', '급여 명세')];
    if (tab === 'leave') return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.leave', '연차및휴가')];
    if (tab === 'staff') return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.staff', '임직원권한')];
    if (path.includes('/hr/recruiting/logs')) return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.recruiting_logs', '감사 로그')];
    if (path.includes('/hr/recruiting')) return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.recruiting', '채용교육 컴플라이언스')];
    if (path.includes('/hr/contracts')) return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.contracts', '근로계약서')];
    if (path.includes('/hr/evaluation')) return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.evaluation', '인사 평가')];
    if (path.includes('/hr/insurances')) return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.insurances', '4대 보험')];
    if (path.includes('/hr/year-end')) return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.year_end', '연말정산')];
    return [safeT('mod.hr', '인사 마스터 & 급여대장'), safeT('sub.hr.dashboard', '인사 대시보드')];
  }

  // 7. 협업목록
  if (path.startsWith('/collaboration') || path.startsWith('/meetings')) {
    if (path.startsWith('/meetings')) return [safeT('nav.collaboration', '협업목록'), safeT('nav.meetings', '온라인 회의 (AI)')];
    if (tab === 'calendar') return [safeT('nav.collaboration', '협업목록'), safeT('sub.collaboration.calendar', '회사 달력')];
    if (tab === 'branches') return [safeT('nav.collaboration', '협업목록'), safeT('sub.collaboration.branches', '지점별 업무 현황')];
    return [safeT('nav.collaboration', '협업목록'), safeT('sub.collaboration.dashboard', '팀 협업 대시보드')];
  }

  // 8. 스마트 결재 라인
  if (path.startsWith('/approval')) return [safeT('mod.approval', '스마트 결재 라인'), safeT('sub.approval.dashboard', '스마트 결재 라인')];

  if (path.startsWith('/billing')) return [safeT('nav.billing', '구독 및 결제 관리'), safeT('nav.billing', '구독 및 결제 관리')];
  return ['COBIL ERP', safeT('nav.dashboard', '메인 대시보드')];
}
