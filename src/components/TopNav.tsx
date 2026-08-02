"use client";

import React, { useState, useEffect, Suspense } from 'react';
import { useNormalizedPathname } from '@/hooks/useNormalizedPathname';
import { useSearchParams } from 'next/navigation';
import { Search, Command, ChevronRight } from 'lucide-react';
import ThemeSegmentToggle from './topnav/ThemeSegmentToggle';
import LanguageSwitcher from './topnav/LanguageSwitcher';
import { useLanguage } from '@/contexts/LanguageContext';

interface TopNavProps {
  onOpenSearch?: () => void;
  isSidebarOpen?: boolean;
}

function TopNavInner({ onOpenSearch, isSidebarOpen = true }: TopNavProps) {
  const pathname = useNormalizedPathname();
  const searchParams = useSearchParams();
  const activeTab = searchParams?.get('tab') || null;

  const [isMac, setIsMac] = useState(false);
  const { t } = useLanguage();

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setIsMac(/Mac|iPod|iPhone|iPad/.test(navigator.platform || navigator.userAgent));
    }
  }, []);

  const getBreadcrumb = (path: string, tab: string | null) => {
    // 1. 스마트 창고 & 재고
    if (path.startsWith('/warehouse')) {
      if (tab === 'transactions' || path.includes('/warehouse/transactions')) return [t('mod.warehouse'), t('sub.warehouse.transactions') || '입출고 내역'];
      if (tab === 'branch-transfer' || path.includes('/warehouse/branch-transfer')) return [t('mod.warehouse'), t('sub.warehouse.branch-transfer') || '지점 간 재고이동'];
      if (tab === 'clients' || path.includes('/warehouse/clients')) return [t('mod.warehouse'), t('sub.warehouse.clients') || '거래처 관리'];
      return [t('mod.warehouse'), t('sub.warehouse.dashboard') || '재고 대시보드'];
    }

    // 2. 스마트 SCM & 물류
    if (path.startsWith('/scm') || path.startsWith('/orders')) {
      if (tab === 'estimates' || path.startsWith('/orders/estimates')) return [t('mod.scm'), t('sub.scm.estimates') || '견적서 관리'];
      if (tab === 'inbound' || path.startsWith('/orders/inbound')) return [t('mod.scm'), t('sub.scm.inbound') || '입고 및 검수'];
      if (tab === 'inventory-audit' || path.startsWith('/orders/inventory-audit')) return [t('mod.scm'), t('sub.scm.audit') || '재고 실사/조정'];
      if (tab === 'pipeline') return [t('mod.scm'), '통합 물류 파이프라인'];
      if (tab === 'shipments' || path.startsWith('/orders/shipments')) return [t('mod.scm'), t('sub.scm.shipments') || '출하 및 배송추적'];
      if (tab === 'returns' || path.startsWith('/orders/returns')) return [t('mod.scm'), t('sub.scm.returns') || '반품/회수 심사'];
      if (tab === 'quality-claims' || path.startsWith('/orders/quality-claims')) return [t('mod.scm'), t('sub.scm.claims') || '품질 하자 클레임'];
      return [t('mod.scm'), t('sub.scm.dashboard') || 'SCM 대시보드'];
    }

    // 3. MES 생산 & 다단계 BOM
    if (path.startsWith('/production')) {
      if (tab === 'bom' || tab === 'boms') return [t('mod.production'), t('sub.production.bom') || 'BOM 목록'];
      if (tab === 'orders' || tab === 'plans') return [t('mod.production'), t('sub.production.orders') || '생산지시 현황'];
      if (tab === 'shadow-tracker' || path.includes('/production/shadow-tracker')) return [t('mod.production'), t('sub.production.shadow') || '그림자 장부 검증'];
      return [t('mod.production'), t('sub.production.dashboard') || 'MES 생산 대시보드'];
    }

    // 4. 스마트 영업 & 수주
    if (path.startsWith('/sales')) {
      if (tab === 'orders' || tab === 'list') return [t('mod.sales'), t('sub.sales.orders') || '수주/발주 통합 관리'];
      if (tab === 'approvals') return [t('mod.sales'), t('sub.sales.approvals') || '발주 결재함'];
      if (tab === 'collections') return [t('mod.sales'), t('sub.sales.collections') || '수금 관리'];
      return [t('mod.sales'), t('sub.sales.dashboard') || '영업 대시보드'];
    }

    // 5. 스마트 회계 & 세무
    if (path.startsWith('/finance')) {
      if (tab === 'expenses' || tab === 'calendar') return [t('mod.finance'), t('sub.finance.expenses') || '지출 현황 (캘린더)'];
      if (tab === 'ledger' || path.includes('/finance/general-ledger')) return [t('mod.finance'), t('sub.finance.ledger') || '총계정원장 (장부)'];
      if (tab === 'journal' || path.includes('/finance/journal-entries')) return [t('mod.finance'), t('sub.finance.journal') || '일반전표 관리'];
      if (tab === 'tax' || path.includes('/finance/tax-finance')) return [t('mod.finance'), t('sub.finance.tax') || '금융/세무 통합관리'];
      if (path.includes('/finance/budget')) return [t('mod.finance'), t('sub.finance.budget') || '예산 관리'];
      if (path.includes('/finance/cards')) return [t('mod.finance'), t('sub.finance.cards') || '법인카드 관리'];
      if (path.includes('/finance/vat')) return [t('mod.finance'), t('sub.finance.vat') || '부가세 신고'];
      return [t('mod.finance'), t('sub.finance.dashboard') || '회계 대시보드'];
    }

    // 6. 인사 마스터 & 급여대장
    if (path.startsWith('/hr')) {
      if (tab === 'attendance') return [t('mod.hr'), t('sub.hr.attendance') || '근태 기록'];
      if (tab === 'payroll') return [t('mod.hr'), t('sub.hr.payroll') || '급여 명세'];
      if (tab === 'leave') return [t('mod.hr'), t('sub.hr.leave') || '연차및휴가'];
      if (tab === 'staff') return [t('mod.hr'), t('sub.hr.staff') || '임직원권한'];
      if (path.includes('/hr/recruiting/logs')) return [t('mod.hr'), '감사 로그'];
      if (path.includes('/hr/recruiting')) return [t('mod.hr'), t('sub.hr.recruiting') || '채용교육 컴플라이언스'];
      if (path.includes('/hr/contracts')) return [t('mod.hr'), t('sub.hr.contracts') || '근로계약서'];
      if (path.includes('/hr/evaluation')) return [t('mod.hr'), t('sub.hr.evaluation') || '인사 평가'];
      if (path.includes('/hr/insurances')) return [t('mod.hr'), t('sub.hr.insurances') || '4대 보험'];
      return [t('mod.hr'), t('sub.hr.dashboard') || '인사 대시보드'];
    }

    // 7. 협업목록
    if (path.startsWith('/collaboration') || path.startsWith('/meetings')) {
      if (path.startsWith('/meetings')) return [t('nav.collaboration') || '협업목록', t('nav.meetings') || '온라인 회의 (AI)'];
      if (tab === 'notice' || tab === 'calendar') return [t('nav.collaboration') || '협업목록', '전사 공통 캘린더 & 공지'];
      return [t('nav.collaboration') || '협업목록', '팀 협업 대시보드'];
    }

    // 8. 스마트 결재 라인
    if (path.startsWith('/approval')) return [t('mod.approval'), t('sub.approval.dashboard') || '스마트 결재 라인'];

    if (path.startsWith('/billing')) return [t('nav.billing') || '요금제', t('nav.billing') || '결제 정보'];
    return ['COBIL ERP', t('nav.dashboard') || '메인 대시보드'];
  };

  const breadcrumbs = getBreadcrumb(pathname, activeTab);

  const triggerSearchModal = () => {
    if (onOpenSearch) {
      onOpenSearch();
    } else {
      const event = new KeyboardEvent('keydown', { key: 'k', metaKey: true, bubbles: true });
      document.dispatchEvent(event);
    }
  };

  return (
    <header className="w-full h-14 md:h-16 bg-white/90 dark:bg-neutral-900/90 backdrop-blur-md border-b border-gray-200 dark:border-neutral-800 px-4 md:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 shrink-0 shadow-sm transition-all duration-300">
      {/* Left: Breadcrumbs (햄버거 버튼과 겹침 방지 pl-14 반응형 패딩 적용) */}
      <div className={`flex items-center gap-2 text-sm text-gray-500 dark:text-gray-400 font-semibold overflow-hidden transition-all duration-300 pl-14 ${!isSidebarOpen ? 'md:pl-14' : 'md:pl-0'}`}>
        <span className="font-bold text-base text-gray-900 dark:text-white truncate">{breadcrumbs[0]}</span>
        <ChevronRight className="w-4 h-4 text-gray-400 shrink-0" />
        <span className="text-gray-600 dark:text-gray-300 truncate">{breadcrumbs[1]}</span>
      </div>

      {/* Right: Controls (Cmd+K Search, Theme, Language) */}
      <div className="flex items-center gap-3 shrink-0">
        {/* Global Cmd+K / Ctrl+K Search trigger button */}
        <button
          onClick={triggerSearchModal}
          className="flex items-center gap-2 px-3.5 py-2 bg-gray-100 dark:bg-neutral-800 hover:bg-gray-200 dark:hover:bg-neutral-700 text-gray-600 dark:text-gray-300 rounded-xl text-sm transition border border-gray-200 dark:border-neutral-700 font-medium"
        >
          <Search className="w-4 h-4 text-gray-400" />
          <span className="hidden sm:inline">{t('nav.searchPlaceholder') || "전역 기능/메뉴 검색"}</span>
          <span className="flex items-center gap-0.5 px-2 py-0.5 rounded bg-white dark:bg-neutral-900 text-xs font-bold text-gray-700 dark:text-gray-300 border border-gray-200 dark:border-neutral-800">
            {isMac ? (
              <>
                <Command className="w-3 h-3" /> K
              </>
            ) : (
              'Ctrl + K'
            )}
          </span>
        </button>

        {/* Theme Segment Toggle */}
        <ThemeSegmentToggle />

        {/* Language Switcher */}
        <LanguageSwitcher />
      </div>
    </header>
  );
}

export default function TopNav(props: TopNavProps) {
  return (
    <Suspense fallback={
      <header className="w-full h-14 md:h-16 bg-white/90 dark:bg-neutral-900/90 backdrop-blur-md border-b border-gray-200 dark:border-neutral-800 px-4 md:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 shrink-0 shadow-sm">
        <div className="pl-14 text-sm text-gray-400 font-semibold animate-pulse">로딩 중...</div>
      </header>
    }>
      <TopNavInner {...props} />
    </Suspense>
  );
}
