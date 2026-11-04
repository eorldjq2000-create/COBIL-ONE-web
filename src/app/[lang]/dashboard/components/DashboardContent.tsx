"use client";
import { useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { toast } from 'sonner';
import { auth } from '@/lib/firebase';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useFeatureFlags } from '@/contexts/FeatureFlagContext';
import { hasPermission } from '@/utils/permissions';
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter';
import FirstDataEmptyState from '@/components/common/FirstDataEmptyState';
import { useLocalAi } from '@/hooks/useLocalAi';
import { useMydbDashboard } from '@/hooks/useMydbDashboard';
import AiSearchTab from '@/components/dashboard/AiSearchTab';
import CustomDashboardTab from '@/components/dashboard/CustomDashboardTab';
import DashboardHeader from '@/components/dashboard/DashboardHeader';
import DashboardCalendar from '@/components/DashboardCalendar';
import InventoryTab from '@/components/dashboard/InventoryTab';
import LockedModuleModal from '@/components/dashboard/LockedModuleModal';
import WeatherParticles from '@/components/dashboard/WeatherParticles';
import type { MascotMood } from '@/components/dashboard/Mascot3D';
import { OnboardingCard } from '@/components/dashboard/OnboardingCard';
import { DashboardTabs } from './DashboardTabs';
import { DashboardWeatherStyles } from './DashboardWeatherStyles';
import { UnassignedUserState } from './UnassignedUserState';
import { useDashboardGreeting } from './useDashboardGreeting';
import { useDashboardShortcutClick } from './useDashboardShortcutClick';
import { useDashboardShortcuts } from './useDashboardShortcuts';
import { useMascotDrag } from './useMascotDrag';
import { useMascotMoodCycler } from './useMascotMoodCycler';
import { useMascotSearchReaction } from './useMascotSearchReaction';

export function DashboardContent() {
  const router = useLocalizedRouter();
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const { isDemoMode } = useFeatureFlags();
  const lang = (useParams()?.lang as string) || 'ko';
  const localAi = useLocalAi();
  const dashboard = useMydbDashboard();
  const [mascotMood, setMascotMood] = useState<MascotMood>('idle');
  const [lockedModule, setLockedModule] = useState<{ id: string; name: string } | null>(null);
  const [mounted, setMounted] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const greetingMessage = useDashboardGreeting(dashboard.isCEO, t);
  const mascot = useMascotDrag(dashboard.setMascotBubble);
  const matchedShortcuts = useDashboardShortcuts(dashboard.lists, dashboard.searchQuery);
  const handleShortcutClick = useDashboardShortcutClick({
    appUser,
    setDashboardTab: (tab) => dashboard.setDashboardTab(tab),
    setSearchQuery: dashboard.setSearchQuery,
    navigate: router.push,
    showError: toast.error,
  });

  useEffect(() => setMounted(true), []);
  useMascotSearchReaction({
    searchQuery: dashboard.searchQuery,
    matchedShortcuts,
    isAiActive: localAi.isAiActive,
    isGenerating: localAi.isGenerating,
    response: localAi.response,
    setIsSearching: dashboard.setIsSearching,
    setMascotMood,
    setMascotBubble: dashboard.setMascotBubble,
  });
  useMascotMoodCycler({
    isDraggingMascot: mascot.isDraggingMascot,
    isSearching: dashboard.isSearching,
    isAiActive: localAi.isAiActive,
    t,
    setMascotMood,
    setMascotBubble: dashboard.setMascotBubble,
  });

  if (appUser?.role === 'personal' || !appUser?.company_code) {
    return (
      <UnassignedUserState
        t={t}
        onSignOut={() => {
          if (auth) auth.signOut();
          // 로그아웃 시 인증 세션 및 클라이언트 캐시 완전 초기화를 위해 전체 새로고침 유지
          window.location.href = '/login';
        }}
      />
    );
  }

  const inventoryTabProps = {
    isCEO: dashboard.isCEO,
    greetingMessage,
    lists: dashboard.lists,
    listCounts: dashboard.listCounts,
    allItems: dashboard.allItems,
    isDownloading: dashboard.isDownloading,
    setIsPrintModalOpen: dashboard.setIsPrintModalOpen,
    handleDownloadBackup: dashboard.handleDownloadBackup,
    lowStockItems: dashboard.lowStockItems,
    expiringItems: dashboard.expiringItems,
    allItemsSearch: dashboard.allItemsSearch,
    setAllItemsSearch: dashboard.setAllItemsSearch,
    paginatedItems: dashboard.paginatedItems,
    handleSort: dashboard.handleSort,
    sortColumn: dashboard.sortColumn,
    sortDirection: dashboard.sortDirection,
    totalPages: dashboard.totalPages,
    currentPage: dashboard.currentPage,
    setCurrentPage: dashboard.setCurrentPage,
    totalCount: dashboard.allItems.length,
    itemsPerPage: 50,
  };

  return (
    <main
      className={`p-4 md:p-6 w-full max-w-none min-h-[calc(100vh-32px)] flex flex-col space-y-6 select-none transition-all duration-[650ms] ease-out ${
        mounted ? 'opacity-100' : 'opacity-0 translate-y-3'
      }`}
    >
      <DashboardWeatherStyles />
      {dashboard.weather && <WeatherParticles status={dashboard.weather.status} />}
      <DashboardHeader companyName={appUser?.company_name || ''} weather={dashboard.weather}
        aiTokens={appUser?.ai_token_balance ?? 10000} region={dashboard.region} setRegion={dashboard.setRegion} />
      <OnboardingCard />
      <FirstDataEmptyState isEmpty={!isDemoMode && dashboard.lists.length === 0} message={t('아직 등록된 창고가 없습니다')}
        actionLabel={t('첫 창고 만들기')} href={`/${lang}/warehouse`} canCreate={hasPermission(appUser, 'canManageWarehouse')} />
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <DashboardTabs
          activeTab={dashboard.dashboardTab}
          onChange={(tab) => {
            dashboard.setDashboardTab(tab);
            if (typeof window !== 'undefined') window.history.pushState(null, '', `/dashboard?tab=${tab}`);
          }}
          t={t}
        />
      </div>
      {dashboard.dashboardTab === 'ai' && (
        <AiSearchTab
          weather={dashboard.weather}
          isSearching={dashboard.isSearching}
          mascotDrag={mascot.mascotDrag}
          dragContainerRef={mascot.dragContainerRef}
          handlePointerDown={mascot.handlePointerDown}
          handlePointerMove={mascot.handlePointerMove}
          handlePointerUp={mascot.handlePointerUp}
          mascotBubble={dashboard.mascotBubble}
          mascotMood={mascotMood}
          isDraggingMascot={mascot.isDraggingMascot}
          fileInputRef={fileInputRef}
          searchQuery={dashboard.searchQuery}
          setSearchQuery={dashboard.setSearchQuery}
          matchedShortcuts={matchedShortcuts}
          handleShortcutClick={handleShortcutClick}
          appUser={appUser}
          localAi={localAi}
          lists={dashboard.lists}
        />
      )}
      {dashboard.dashboardTab === 'custom' && <CustomDashboardTab inventoryTabProps={inventoryTabProps} />}
      {dashboard.dashboardTab === 'inventory' && <InventoryTab {...inventoryTabProps} />}
      {dashboard.dashboardTab === 'calendar' && <DashboardCalendar />}
      <LockedModuleModal
        lockedModule={lockedModule}
        onClose={() => setLockedModule(null)}
        routerPush={router.push}
      />
    </main>
  );
}
