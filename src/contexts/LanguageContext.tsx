"use client";

import React, { createContext, useContext, useState, useEffect } from 'react';

export type Language = 'KO' | 'EN' | 'JP' | 'ZH';

interface LanguageContextType {
  lang: Language;
  setLang: (lang: Language) => void;
  t: (key: string) => string;
  formatCurrency: (amount: number) => string;
}

const translations: Record<Language, Record<string, string>> = {
  KO: {
    'nav.dashboard': '재고 대시보드',
    'nav.transactions': '입출고 내역',
    'nav.transfer': '지점 간 재고이동',
    'nav.clients': '거래처 관리',
    'nav.meetings': '온라인 회의 (AI)',
    'nav.notice': '공지사항게시판',
    'nav.settings': '시스템설정',
    'nav.billing': '구독 및 결제 관리',
    'nav.logout': '안전하게 로그아웃',
    'nav.guest': '게스트님',
    'nav.admin': '관리자',
    'nav.erpModules': 'ERP 확장 모듈',
    
    // Modules
    'mod.warehouse': '스마트 창고 & 재고',
    'mod.sales': '스마트 영업 & 수주',
    'mod.finance': '스마트 회계 & 세무',
    'mod.production': '생산 & 다단계 BOM',
    'mod.hr': '인사 마스터 & 급여대장',
    'mod.approval': '스마트 결재 라인',
    'mod.scm': '스마트 SCM & 물류',

    // Sub items
    'sub.warehouse.dashboard': '재고 대시보드',
    'sub.warehouse.transactions': '입출고 내역',
    'sub.warehouse.transfer': '지점 간 재고이동',
    'sub.warehouse.clients': '거래처 관리',

    'sub.sales.dashboard': '영업 대시보드',
    'sub.sales.orders': '수주/발주 통합 관리',
    'sub.sales.approvals': '발주 결재함',
    'sub.sales.collections': '수금 관리',

    'sub.finance.dashboard': '회계 대시보드',
    'sub.finance.expenses': '지출 현황 (캘린더)',
    'sub.finance.ledger': '총계정원장 (장부)',
    'sub.finance.journal': '일반전표 관리',
    'sub.finance.tax': '금융/세무 통합관리',

    'fin.exp.title': '지점별 지출 현황 (캘린더)',
    'fin.exp.subtitle': '고정 지출 및 변동 지출을 필터링하여 조회하며 세무 컴플라이언스를 검증합니다.',
    'fin.exp.taxRuleTitle': '2026 차세대 금융-세무 가산세 룰 엔진 (V15.2)',
    'fin.exp.taxRuleSubtitle': '국세기본법 제47조의5 및 IFRS 18 투자 범주 영업외 격리 정책 모니터링',
    'fin.exp.depTitle': '감가상각 5년 정률법 대사',
    'fin.exp.cost': '취득원가',
    'fin.exp.salvage': '잔존가치',
    'fin.exp.prevBook': '전기말 장부가액',
    'fin.exp.currentYear': '현재 상각 연차',
    'fin.exp.btnDep': '상각비 이중 대사 검증',
    'fin.exp.penaltyTitle': '원천징수 지연가산세 (최대 10%)',
    'fin.exp.unpaid': '미납세액 (원)',
    'fin.exp.delayDays': '지연 일수',
    'fin.exp.btnPenalty': '지연 가산세 계산',
    'fin.exp.ifrsTitle': 'IFRS 18 투자 손익 범주 분류',
    'fin.exp.relType': '관계기업/공동기업 유형',
    'fin.exp.associate': '관계기업 (Associate)',
    'fin.exp.joint': '공동기업 (Joint Venture)',
    'fin.exp.subsidiary': '종속기업 (Operating Area)',
    'fin.exp.btnIfrs': 'IFRS 18 계정 분류 판별',
    'fin.exp.loading': '지출 현황 데이터 로딩 중...',

    'sub.production.dashboard': '생산 대시보드',
    'sub.production.bom': 'BOM 목록',
    'sub.production.orders': '생산지시 현황',

    'sub.hr.dashboard': '인사 대시보드',
    'sub.hr.attendance': '근태 기록',
    'sub.hr.payroll': '급여 명세',
    'sub.hr.leave': '연차및휴가',
    'sub.hr.staff': '임직원권한',
    'sub.hr.recruiting': '채용교육 컴플라이언스',

    'sub.approval.dashboard': '결재 대시보드',
    'sub.approval.mine': '내 결재 문서',
    'sub.approval.pending': '결재 대기함',

    'sub.scm.dashboard': 'SCM 대시보드',
    'sub.scm.estimates': '견적서 관리',
    'sub.scm.inbound': '입고 및 검수',
    'sub.scm.shipments': '출하 및 배송추적',
    'sub.scm.returns': '반품/회수 심사',
    'sub.scm.audit': '재고 실사/조정',
    'sub.scm.claims': '품질 하자 클레임',

    'billing.staffLimit': '이용 가능 직원 수',
    'billing.baseStaff': '기본 5명 제공',
    'billing.extraStaff': '선택 모듈당 5명 추가',

    'nav.searchPlaceholder': '전역 기능/메뉴 검색',
    'dash.aiTitle': '코빌원 AI 업무 비서',
    'dash.searchTitle': '무엇이든 검색해 보세요',
    'dash.aiDesc': '실시간 날씨/환율 질문, 재고/지출/결재 대기 요약, 엑셀 첨부 자동 등록까지 대행합니다.',
    'dash.searchDesc': '창고 지점, 자재 목록, 인사/회계 사이드바 메뉴 등 코빌원의 모든 위치로 이동할 수 있습니다.',

    'wh.syncMessage': '실시간 회사 재고 상태 분석을 시작합니다.',
    'wh.print': '창고 인쇄하기',
    'wh.backup': '전체 창고 백업',
    'wh.downloading': '다운로드 중...',
    'wh.statTitle': '실시간 창고 데이터 종합',
    'wh.statDesc': '지점별 인벤토리 및 모니터링 현황',
    'wh.totalWarehouses': '총 창고 수',
    'wh.totalItems': '총 자재 종류',
    'wh.unitCount': '개',
    'wh.unitTypes': '종',
    'wh.distribution': '보유 자재 수량 분포',
    'wh.ratioTitle': '자재 재고 상태 비율',
    'wh.ratioDesc': '품절/부족/유통기한 상태 분석',
    'wh.statusNormal': '정상 재고',
    'wh.statusLow': '재고 부족',
    'wh.statusExpiring': '유통기한 임박',
    'wh.statusOverlap': '부족 및 임박',
    'wh.statusExpired': '유통기한 만료',

    'tbl.realtimeTitle': '전체 자재 실시간 목록',
    'tbl.totalTypes': '전체',
    'tbl.searchPlaceholder': '자재명, 바코드 검색...',
    'tbl.itemName': '자재명',
    'tbl.skuCode': '바코드(SKU)',
    'tbl.status': '상태',
    'tbl.quantity': '수량',
    'tbl.safetyStock': '안전재고',
    'tbl.warehouse': '창고',
    'tbl.noItems': '자재가 없습니다.',

    'alert.noLowStock': '부족한 자재 없음',
    'alert.lowStockTitle': '재고 부족 알림',
    'alert.noExpiringRisk': '유통기한 위험 없음',
    'alert.expiringTitle': '유통기한 임박/만료',

    'tab.aiSearch': 'AI 검색 홈',
    'tab.calendar': '일정/캘린더',
    'tab.inventory': '재고 대시보드',
    'dash.headerSuffix': '대시보드',

    // Finance Module
    'fin.title': '회계 및 재무 대시보드',
    'fin.subtitle': '실시간 현금 흐름 및 매출 총이익률 요약',
    'fin.cashAssets': '실시간 가용 현금 자산 (Cash & Equivalents)',
    'fin.momGrowth': '전월 대비 +15.4% 증가',
    'fin.expectedRevenue': '이번 달 예상 수입 (Accounts Receivable)',
    'fin.fixedExpenses': '이번 달 확정 지출 (Accounts Payable)',
    'fin.grossMargin': '매출 총이익률 (Gross Margin)',
    'fin.aboveAvg': '업계 평균(35%) 상회',
    'fin.accumRevenue': '누적 매출액',
    'fin.cogs': '매출원가(COGS)',
    'fin.cashForecast': 'AI 기반 30일 현금 흐름 예측 (Cash Flow Forecast)',
    'fin.past30': '과거 30일 (Historical)',
    'fin.today': '현재 (Today)',
    'fin.next30': '향후 30일 예측 (Predicted)',

    // Approval Module
    'app.title': '다목적 전자결재 시스템',
    'app.subtitle': '결재 기안, 휴가신청서 등 전자결재선 승인 관리',
    'app.createDraft': '결재 기안서 작성',
    'app.kpiPending': '결재 대기 문서',
    'app.kpiMyProgress': '내가 상신한 기안 (진행)',
    'app.kpiProcessed': '내가 처리한 결재',
    'app.kpiAllDocs': '전체 문서함',
    'app.menuMyApproval': '내 결재',
    'app.menuMyDocs': '내 문서',
    'app.menuDocBox': '문서함',
    'app.menuManage': '관리',
    'app.lblPending': '승인 대기',
    'app.lblToCheck': '확인할 문서',
    'app.lblProcessed': '내가 처리한 문서',
    'app.lblMyDrafts': '내가 기안',
    'app.lblMyProgress': '진행 중',
    'app.lblCompleted': '완료',
    'app.lblRejected': '반려',
    'app.lblTemp': '임시 저장',
    'app.lblAllDocs': '전체 문서',
    'app.lblRefDocs': '참조 문서',
    'app.lblFormManage': '결재 양식 관리',
    'app.colCategory': '구분',
    'app.colTitle': '제목',
    'app.colRequester': '기안자',
    'app.colProgress': '결재선 진행도',
    'app.colAmount': '금액',
    'app.stPending': '결재중',
    'app.stApproved': '승인완료',
    'app.stRejected': '반려',
    'app.loading': '결재 문서를 불러오는 중...',
    'app.noDocs': '표시할 결재 문서가 없습니다.',
  },
  EN: {
    'nav.dashboard': 'Inventory Dashboard',
    'nav.transactions': 'In/Out History',
    'nav.transfer': 'Branch Transfer',
    'nav.clients': 'Client Management',
    'nav.meetings': 'Online Meetings (AI)',
    'nav.notice': 'Notice Board',
    'nav.settings': 'System Settings',
    'nav.billing': 'Subscription & Billing',
    'nav.logout': 'Sign Out Safely',
    'nav.guest': 'Guest',
    'nav.admin': 'Administrator',
    'nav.erpModules': 'ERP Modules',

    // Modules
    'mod.warehouse': 'Smart Warehouse & Inventory',
    'mod.sales': 'Smart Sales & Orders',
    'mod.finance': 'Smart Finance & Tax',
    'mod.production': 'Production & Multi-BOM',
    'mod.hr': 'HR Master & Payroll',
    'mod.approval': 'Smart Approval Line',
    'mod.scm': 'Smart SCM & Logistics',

    // Sub items
    'sub.warehouse.dashboard': 'Inventory Dashboard',
    'sub.warehouse.transactions': 'In/Out Log',
    'sub.warehouse.transfer': 'Branch Transfer',
    'sub.warehouse.clients': 'Clients',

    'sub.sales.dashboard': 'Sales Dashboard',
    'sub.sales.orders': 'Integrated Orders',
    'sub.sales.approvals': 'Order Approvals',
    'sub.sales.collections': 'Collections',

    'sub.finance.dashboard': 'Finance Dashboard',
    'sub.finance.expenses': 'Expense Calendar',
    'sub.finance.ledger': 'General Ledger',
    'sub.finance.journal': 'Journal Entries',
    'sub.finance.tax': 'Tax & Finance',

    'sub.production.dashboard': 'Production Dashboard',
    'sub.production.bom': 'BOM List',
    'sub.production.orders': 'Work Orders',

    'sub.hr.dashboard': 'HR Dashboard',
    'sub.hr.attendance': 'Attendance Log',
    'sub.hr.payroll': 'Pay Stubs',
    'sub.hr.leave': 'Leaves & Vacations',
    'sub.hr.staff': 'Staff Roles',
    'sub.hr.recruiting': 'Recruiting & Compliance',

    'sub.approval.dashboard': 'Approval Dashboard',
    'sub.approval.mine': 'My Documents',
    'sub.approval.pending': 'Pending Box',

    'sub.scm.dashboard': 'SCM Dashboard',
    'sub.scm.estimates': 'Estimates Management',
    'sub.scm.inbound': 'Inbound & Inspection',
    'sub.scm.shipments': 'Shipments & Tracking',
    'sub.scm.returns': 'Returns & Audit',
    'sub.scm.audit': 'Inventory Audit',
    'sub.scm.claims': 'Quality Claims',

    'billing.staffLimit': 'Available Staff Slots',
    'billing.baseStaff': '5 Base Slots',
    'billing.extraStaff': '+5 Slots per Module',

    'nav.searchPlaceholder': 'Search features / menus',
    'dash.aiTitle': 'COBIL AI Assistant',
    'dash.searchTitle': 'Search Anything',
    'dash.aiDesc': 'Real-time weather/forex, inventory/expenses summary, excel auto-import.',
    'dash.searchDesc': 'Quickly navigate to any warehouse, material, HR, finance menu in COBIL.',

    'wh.syncMessage': 'Initiating real-time company inventory analysis.',
    'wh.print': 'Print Warehouses',
    'wh.backup': 'Backup All Warehouses',
    'wh.downloading': 'Downloading...',
    'wh.statTitle': 'Real-time Warehouse Summary',
    'wh.statDesc': 'Branch inventory & monitoring status',
    'wh.totalWarehouses': 'Total Warehouses',
    'wh.totalItems': 'Total Material Types',
    'wh.unitCount': '',
    'wh.unitTypes': ' Types',
    'wh.distribution': 'Material Quantity Distribution',
    'wh.ratioTitle': 'Inventory Status Ratio',
    'wh.ratioDesc': 'Out of stock / Low / Expiration analysis',
    'wh.statusNormal': 'Normal Stock',
    'wh.statusLow': 'Low Stock',
    'wh.statusExpiring': 'Expiring Soon',
    'wh.statusOverlap': 'Low & Expiring',
    'wh.statusExpired': 'Expired',

    'tbl.realtimeTitle': 'Real-time Material Inventory',
    'tbl.totalTypes': 'Total',
    'tbl.searchPlaceholder': 'Search item name, SKU...',
    'tbl.itemName': 'Item Name',
    'tbl.skuCode': 'SKU Code',
    'tbl.status': 'Status',
    'tbl.quantity': 'Qty',
    'tbl.safetyStock': 'Safety Stock',
    'tbl.warehouse': 'Warehouse',
    'tbl.noItems': 'No materials found.',

    'alert.noLowStock': 'No Low Stock Items',
    'alert.lowStockTitle': 'Low Stock Alert',
    'alert.noExpiringRisk': 'No Expiration Risk',
    'alert.expiringTitle': 'Expiring / Expired Alert',

    'tab.aiSearch': 'AI Search Home',
    'tab.calendar': 'Schedule / Calendar',
    'tab.inventory': 'Inventory Dashboard',
    'dash.headerSuffix': 'Dashboard',

    // Finance Module
    'fin.title': 'Finance Dashboard',
    'fin.subtitle': 'Real-time cash flow & gross margin summary',
    'fin.cashAssets': 'Cash & Equivalents',
    'fin.momGrowth': '+15.4% vs last month',
    'fin.expectedRevenue': 'Accounts Receivable (Expected)',
    'fin.fixedExpenses': 'Accounts Payable (Confirmed)',
    'fin.grossMargin': 'Gross Margin Ratio',
    'fin.aboveAvg': 'Above industry avg (35%)',
    'fin.accumRevenue': 'Accumulated Revenue',
    'fin.cogs': 'Cost of Goods Sold (COGS)',
    'fin.cashForecast': 'AI 30-Day Cash Flow Forecast',
    'fin.past30': 'Historical (30 Days)',
    'fin.today': 'Today',
    'fin.next30': 'Predicted (30 Days)',

    // Approval Module
    'app.title': 'E-Approval System',
    'app.subtitle': 'Document draft, leave requests & line approval management',
    'app.createDraft': 'New Approval Document',
    'app.kpiPending': 'Pending Documents',
    'app.kpiMyProgress': 'My In-Progress Drafts',
    'app.kpiProcessed': 'My Processed Approvals',
    'app.kpiAllDocs': 'All Document Box',
    'app.menuMyApproval': 'My Approvals',
    'app.menuMyDocs': 'My Documents',
    'app.menuDocBox': 'Document Box',
    'app.menuManage': 'Management',
    'app.lblPending': 'Pending Approval',
    'app.lblToCheck': 'To Check',
    'app.lblProcessed': 'My Processed',
    'app.lblMyDrafts': 'My Drafts',
    'app.lblMyProgress': 'In Progress',
    'app.lblCompleted': 'Completed',
    'app.lblRejected': 'Rejected',
    'app.lblTemp': 'Draft / Temporary',
    'app.lblAllDocs': 'All Documents',
    'app.lblRefDocs': 'Reference Docs',
    'app.lblFormManage': 'Approval Template Setup',
    'app.colCategory': 'Category',
    'app.colTitle': 'Title',
    'app.colRequester': 'Requester',
    'app.colProgress': 'Approval Progress',
    'app.colAmount': 'Amount',
    'app.stPending': 'In Progress',
    'app.stApproved': 'Approved',
    'app.stRejected': 'Rejected',
    'app.loading': 'Loading approval documents...',
    'app.noDocs': 'No approval documents found.',

    // Missing UI Translations
    '코드빌더 Dashboard': 'CodeBuilder Dashboard',
    '내 캘린더 통합 캘린더': 'My Calendar / Integrated Calendar',
    '내 캘린더': 'My Calendar',
    '통합 캘린더': 'Integrated Calendar',
    '일': 'Sun',
    '월': 'Mon',
    '화': 'Tue',
    '수': 'Wed',
    '목': 'Thu',
    '금': 'Fri',
    '토': 'Sat',
    '주의 및 경고 현황': 'Alerts & Warnings',
    '부족': 'short',
    '안전재고:': 'Safety Stock:',
    '(현재': '(Current: ',
    '현재': 'Current',
    '입출고 내역': 'In/Out History',
    '전체 내역': 'All History',
    '임고 내역': 'Inbound',
    '출고 내역': 'Outbound',
    '생산 (자동차감)': 'Production (Auto)',
    '창고 재고이동': 'Warehouse Transfer',
    '거래처 관리': 'Client Management',
    '만료': 'Expired',
    '만료됨': 'Expired',
    '재고:': 'Stock:',
    '자재가 없습니다.': 'No materials found.',
    '안전재고': 'Safety Stock',
    '창고': 'Warehouse',
    '총': 'Total ',
    '개 중': ' of ',
    '이전': 'Prev',
    '다음': 'Next',
  },
  JP: {
    'nav.dashboard': '在庫ダッシュボード',
    'nav.transactions': '入出庫履歴',
    'nav.transfer': '拠点間移動',
    'nav.clients': '取引先管理',
    'nav.meetings': 'オンライン会議 (AI)',
    'nav.notice': 'お知らせ掲示板',
    'nav.settings': 'システム設定',
    'nav.billing': 'サブスク・決済管理',
    'nav.logout': 'ログアウト',
    'nav.guest': 'ゲスト様',
    'nav.admin': '管理者',
    'nav.erpModules': 'ERP拡張モジュール',

    // Modules
    'mod.warehouse': 'スマート倉庫＆在庫',
    'mod.sales': 'スマート営業＆受注',
    'mod.finance': 'スマート会計＆税務',
    'mod.production': '生産＆多段階BOM',
    'mod.hr': '人事マスター＆給与台帳',
    'mod.approval': 'スマート決済ライン',
    'mod.scm': 'スマートSCM＆物流',

    // Sub items
    'sub.warehouse.dashboard': '在庫ダッシュボード',
    'sub.warehouse.transactions': '入出庫履歴',
    'sub.warehouse.transfer': '拠点間在庫移動',
    'sub.warehouse.clients': '取引先管理',

    'sub.sales.dashboard': '営業ダッシュボード',
    'sub.sales.orders': '受発注統合管理',
    'sub.sales.approvals': '発注決済箱',
    'sub.sales.collections': '集金管理',

    'sub.finance.dashboard': '会計ダッシュボード',
    'sub.finance.expenses': '支出現況 (カレンダー)',
    'sub.finance.ledger': '総勘定元帳',
    'sub.finance.journal': '一般仕訳帳',
    'sub.finance.tax': '金融・税務統合管理',

    'sub.production.dashboard': '生産ダッシュボード',
    'sub.production.bom': 'BOMリスト',
    'sub.production.orders': '生産指示現況',

    'sub.hr.dashboard': '人事ダッシュボード',
    'sub.hr.attendance': '勤怠記録',
    'sub.hr.payroll': '給与明細',
    'sub.hr.leave': '年休・休暇',
    'sub.hr.staff': 'スタッフ権限',
    'sub.hr.recruiting': '採用・コンプライアンス',

    'sub.approval.dashboard': '決済ダッシュボード',
    'sub.approval.mine': '私の決済文書',
    'sub.approval.pending': '決済待機箱',

    'sub.scm.dashboard': 'SCMダッシュボード',
    'sub.scm.estimates': '見積書管理',
    'sub.scm.inbound': '入荷・検品',
    'sub.scm.shipments': '出荷・配送追跡',
    'sub.scm.returns': '返品・回収審査',
    'sub.scm.audit': '棚卸・調整',
    'sub.scm.claims': '品質クレーム',

    'billing.staffLimit': '利用可能スタッフ数',
    'billing.baseStaff': '基本5名提供',
    'billing.extraStaff': 'モジュール毎に5名追加',

    'nav.searchPlaceholder': '全域機能・メニュー検索',
    'dash.aiTitle': 'COBIL AI業務秘書',
    'dash.searchTitle': '何でも検索してみてください',
    'dash.aiDesc': 'リアルタイム天気/為替質問、在庫/支出/決済待機要約、Excel添付自動登録まで代行します。',
    'dash.searchDesc': '倉庫拠点、資材リスト、人事/会計サイドバーメニューなどCOBILのすべての位置に移動できます。',
  },
  ZH: {
    'nav.dashboard': '库存仪表板',
    'nav.transactions': '出入库明细',
    'nav.transfer': '调拨管理',
    'nav.clients': '往来单位管理',
    'nav.meetings': '在线会议 (AI)',
    'nav.notice': '公告栏',
    'nav.settings': '系统设置',
    'nav.billing': '订阅与账单管理',
    'nav.logout': '安全退出',
    'nav.guest': '访客',
    'nav.admin': '管理员',
    'nav.erpModules': 'ERP 扩展模块',

    // Modules
    'mod.warehouse': '智能仓库与库存',
    'mod.sales': '智能销售与订单',
    'mod.finance': '智能财务与税务',
    'mod.production': '生产与多级 BOM',
    'mod.hr': '人事主数据与薪酬',
    'mod.approval': '智能审批流',
    'mod.scm': '智能 SCM 与物流',

    // Sub items
    'sub.warehouse.dashboard': '库存仪表板',
    'sub.warehouse.transactions': '出入库明细',
    'sub.warehouse.transfer': '分公司调拨',
    'sub.warehouse.clients': '往来单位管理',

    'sub.sales.dashboard': '销售仪表板',
    'sub.sales.orders': '购销订单综合管理',
    'sub.sales.approvals': '采购审批箱',
    'sub.sales.collections': '收款管理',

    'sub.finance.dashboard': '财务仪表板',
    'sub.finance.expenses': '支出日历',
    'sub.finance.ledger': '总分类账',
    'sub.finance.journal': '记账凭证',
    'sub.finance.tax': '金融税务综合管理',

    'sub.production.dashboard': '生产仪表板',
    'sub.production.bom': 'BOM 清单',
    'sub.production.orders': '生产派工单',

    'sub.hr.dashboard': '人事仪表板',
    'sub.hr.attendance': '考勤打卡记录',
    'sub.hr.payroll': '工资条明细',
    'sub.hr.leave': '年假与休假',
    'sub.hr.staff': '员工权限',
    'sub.hr.recruiting': '招聘培训合规',

    'sub.approval.dashboard': '审批仪表板',
    'sub.approval.mine': '我的审批单',
    'sub.approval.pending': '待我审批',

    'sub.scm.dashboard': 'SCM 仪表板',
    'sub.scm.estimates': '报价单管理',
    'sub.scm.inbound': '入库质检',
    'sub.scm.shipments': '发货物流追踪',
    'sub.scm.returns': '退货回收审核',
    'sub.scm.audit': '盘点盘亏调整',
    'sub.scm.claims': '质量客诉索赔',

    'billing.staffLimit': '可接入员工数',
    'billing.baseStaff': '基础包含 5 人',
    'billing.extraStaff': '每个模块额外增加 5 人',

    'nav.searchPlaceholder': '全局功能/菜单搜索',
    'dash.aiTitle': 'COBIL AI 业务助手',
    'dash.searchTitle': '搜索任意内容',
    'dash.aiDesc': '实时天气/汇率查询，库存/支出/待办汇总，Excel 附件自动导入。',
    'dash.searchDesc': '快速跳转至仓库、物料、人事、财务等任意 COBIL 页面。',
  }
};

const LanguageContext = createContext<LanguageContextType>({
  lang: 'KO',
  setLang: () => {},
  t: (key: string) => key,
  formatCurrency: (amount: number) => String(amount),
});

export const LanguageProvider = ({ children }: { children: React.ReactNode }) => {
  const [lang, setLangState] = useState<Language>('KO');

  useEffect(() => {
    const saved = localStorage.getItem('app_lang') as Language;
    if (saved && ['KO', 'EN', 'JP', 'ZH'].includes(saved)) {
      setLangState(saved);
    }
  }, []);

  const setLang = (newLang: Language) => {
    setLangState(newLang);
    localStorage.setItem('app_lang', newLang);
  };

  const t = (key: string): string => {
    return translations[lang]?.[key] || translations['KO']?.[key] || key;
  };

  const formatCurrency = (amount: number): string => {
    const safeAmount = amount ?? 0;
    const config: Record<Language, { locale: string; currency: string }> = {
      KO: { locale: 'ko-KR', currency: 'KRW' },
      EN: { locale: 'en-US', currency: 'USD' },
      JP: { locale: 'ja-JP', currency: 'JPY' },
      ZH: { locale: 'zh-CN', currency: 'CNY' },
    };
    const { locale, currency } = config[lang] || config.KO;
    return new Intl.NumberFormat(locale, { style: 'currency', currency, maximumFractionDigits: 0 }).format(safeAmount);
  };

  return (
    <LanguageContext.Provider value={{ lang, setLang, t, formatCurrency }}>
      {children}
    </LanguageContext.Provider>
  );
};

export const useLanguage = () => useContext(LanguageContext);
