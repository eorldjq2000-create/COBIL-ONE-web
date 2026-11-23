import { CreditCard, Calculator, Users, FileCheck } from 'lucide-react'
import { ErpModuleDef } from './types'

export function getBusinessModules(t: any, hasModule: (id: string) => boolean): ErpModuleDef[] {
  return [
    {
      key: "sales",
      permissionKey: "canViewSales",
      label: t('mod.sales'),
      icon: CreditCard,
      enabled: hasModule("sales"),
      groups: [
        {
          key: "sales-group-1",
          label: t('group.sales.management') || "영업 & 수주 현황",
          items: [
            { key: "dashboard", href: "/sales", label: t('sub.sales.dashboard') },
            { key: "quotes", href: "/orders/estimates", label: t('sub.sales.quotes') || '견적 관리' },
            { key: "orders", href: "/sales?tab=orders", label: t('sub.sales.orders') || '수주 등록' },
            { key: "approvals", href: "/sales?tab=approvals", label: t('sub.sales.approvals') || '발주 결재함' },
            { key: "collections", href: "/sales?tab=collections", label: t('sub.sales.collections') || '수금 관리' },
            { key: "crm", href: "/sales?tab=crm", label: t('sub.sales.crm') || '고객 관리(CRM)' }
          ]
        },
        {
          key: "sales-group-2",
          label: t('group.sales.shipment') || "출하 & 단가 관리",
          items: [
            { key: "shipments", href: "/sales?tab=shipment", label: t('sub.sales.shipments') || '영업 출하 관리' },
            { key: "pricing", href: "/sales?tab=pricing", label: t('sub.sales.pricing') || '거래처별 단가표' },
            { key: "portal", href: "/sales?tab=portal", label: t('sub.sales.portal') || '고객 수주 포털' },
            { key: "service", href: "/service", label: t('AS·서비스 관리') },
            { key: "samples", href: "/sales/samples", label: t('샘플 관리') }
          ]
        }
      ]
    },
    {
      key: "finance",
      permissionKey: "canViewFinance",
      label: t('mod.finance'),
      icon: Calculator,
      enabled: hasModule("finance"),
      groups: [
        {
          key: "fin-group-1",
          label: t('group.finance.entries') || "전표 & 장부 관리",
          items: [
            { key: "dashboard", href: "/finance", label: t('sub.finance.dashboard') },
            { key: "journal-entries", href: "/finance/journal-entries", label: t('sub.finance.journal_entries') || '일반전표' },
            { key: "general-ledger", href: "/finance/general-ledger", label: t('sub.finance.general_ledger') || '총계정원장' },
            { key: "statements", href: "/finance/general-ledger?tab=statements", label: t('sub.finance.statements') || '재무제표' },
            { key: "year-close", href: "/finance/year-close", label: t('연말 결산') }
          ]
        },
        {
          key: "fin-group-2",
          label: t('group.finance.treasury') || "자금관리",
          items: [
            { key: "bank", href: "/finance/bank", label: t('sub.finance.bank') || '통장 스크래핑' },
            { key: "treasury", href: "/finance/treasury", label: t('sub.finance.treasury') || '시금고/자금 집행' },
            { key: "cards", href: "/finance/cards", label: t('sub.finance.cards') || '법인카드 관리' }
          ]
        },
        {
          key: "fin-group-3",
          label: t('group.finance.tax_mgmt') || "세무관리",
          items: [
            { key: "vat", href: "/finance/vat", label: t('sub.finance.vat') || '부가세 신고 자료' },
            { key: "tax-finance", href: "/finance/tax-finance", label: t('sub.finance.tax_finance') || '세금계산서 발행대장' }
          ]
        },
        {
          key: "fin-group-4",
          label: t('group.finance.reports') || "리포트",
          items: [
            { key: "expenses", href: "/finance/expenses", label: t('sub.finance.expenses') || '경비 청구' },
            { key: "budget", href: "/finance/budget", label: t('sub.finance.budget') || '예산 관리' },
            { key: "fixed-assets", href: "/finance/fixed-assets", label: t('sub.finance.fixed_assets') || '고정자산 대장' },
            { key: "aging", href: "/finance/aging", label: t('sub.finance.aging') || '채권/채무 연체분석' }
          ]
        }
      ]
    },
    {
      key: "hr",
      permissionKey: "canViewHR",
      label: t('mod.hr'),
      icon: Users,
      enabled: hasModule("hr"),
      groups: [
        {
          key: "hr-group-1",
          label: t('group.hr.attendance') || "근태 & 급여 집행",
          items: [
            { key: "dashboard", href: "/hr", label: t('sub.hr.dashboard') },
            { key: "attendance", href: "/hr?tab=attendance", label: t('sub.hr.attendance') },
            { key: "payroll", href: "/hr?tab=payroll", label: t('sub.hr.payroll') },
            { key: "leave", href: "/hr?tab=leave", label: t('sub.hr.leave') },
            { key: "compliance", href: "/hr?tab=compliance", label: t('sub.hr.compliance') || '근로기준·퇴직금' }
          ]
        },
        {
          key: "hr-group-2",
          label: t('group.hr.staff') || "인사 정보 & 채용/평가",
          items: [
            { key: "staff", href: "/hr?tab=staff", label: t('sub.hr.staff') },
            { key: "contracts", href: "/hr/contracts", label: t('sub.hr.contracts') || '전자 근로계약서' },
            { key: "insurances", href: "/hr/insurances", label: t('sub.hr.insurances') || '4대보험 정산' },
            { key: "year-end", href: "/hr/year-end", label: t('sub.hr.year_end') || '연말정산' },
            { key: "withholding", href: "/hr/withholding", label: t('원천세 신고 자료') },
            { key: "recruiting", href: "/hr/recruiting", label: t('sub.hr.recruiting') || '채용 관리 (ATS)' },
            { key: "recruiting-logs", href: "/hr/recruiting/logs", label: t('sub.hr.recruiting_logs') || '채용 데이터 다운로드 이력' },
            { key: "evaluation", href: "/hr/evaluation", label: t('sub.hr.evaluation') || '360도 인사평가' },
            { key: "mbo", href: "/hr/mbo", label: t('sub.hr.mbo') || 'MBO 평가' },
            { key: "wbs-timesheet", href: "/hr/wbs-timesheet", label: t('sub.hr.wbs_timesheet') || 'WBS 타임시트' }
          ]
        }
      ]
    },
    {
      key: "approval",
      permissionKey: "canViewApproval",
      label: t('mod.approval'),
      icon: FileCheck,
      enabled: hasModule("approval"),
      groups: [
        {
          key: "appr-group-1",
          label: t('group.approval.box') || "결재함 & 기안",
          items: [
            { key: "box", href: "/approval", label: t('sub.approval.box') || '전자결재함' },
            { key: "enterprise", href: "/approval/enterprise", label: t('sub.approval.enterprise') || '엔터프라이즈 결재선' },
            { key: "my-leave", href: "/hr/my-leave", label: t('내 연차') }
          ]
        }
      ]
    },
    {
      key: "collaboration",
      permissionKey: "canViewCollaboration",
      label: t('mod.collaboration') || t('group.collaboration.main') || '팀 협업 워크스페이스',
      icon: Users,
      enabled: hasModule("collaboration"),
      groups: [
        {
          key: "collab-group-1",
          label: t('group.collaboration.main') || "팀 협업 워크스페이스",
          items: [
            { key: "dashboard", href: "/collaboration", label: t('sub.collaboration.dashboard') || t('팀 협업 대시보드') || '협업 대시보드' },
            { key: "tasks", href: "/collaboration?tab=tasks", label: t('sub.collaboration.tasks') || '프로젝트 작업 목록' },
            { key: "branches", href: "/collaboration?tab=branches", label: t('sub.collaboration.branches') || '지점별 업무 현황' },
            { key: "calendar", href: "/collaboration?tab=calendar", label: t('sub.collaboration.calendar') || '전사 공통 캘린더' },
            { key: "notice", href: "/board/notice", label: t('sub.collaboration.notice') || t('nav.boardNotice') || '공지사항' },
            { key: "documents", href: "/collaboration/documents", label: t('사내 문서함') },
            { key: "helpdesk", href: "/collaboration/helpdesk", label: t('사내 헬프데스크') },
            { key: "projects", href: "/collaboration/projects", label: t('프로젝트 관리 (PMS)') },
            { key: "rental", href: "/collaboration/rental", label: t('리스·렌탈 계약 관리') }
          ]
        }
      ]
    }
  ]
}
