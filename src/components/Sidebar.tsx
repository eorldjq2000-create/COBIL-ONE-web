"use client"

import React, { Suspense } from 'react'
import { useSidebarMenu } from "@/hooks/useSidebarMenu"
import AlarmCenter from "./AlarmCenter"
import NotificationPermissionTrigger from "./NotificationPermissionTrigger"

import SidebarMenuHeader from "./sidebar/SidebarMenuHeader"
import SidebarMenuList from "./sidebar/SidebarMenuList"
import UpgradePromptModal from "./sidebar/UpgradePromptModal"
import WarehouseEditModal from "./sidebar/WarehouseEditModal"
import WarehouseCreateModal from "./sidebar/WarehouseCreateModal"
import { useLanguage } from "@/contexts/LanguageContext";

interface SidebarProps {
  isOpen: boolean
  onClose: () => void
  dragOffset?: number | null
}

export default function Sidebar({ isOpen, onClose, dragOffset = null }: SidebarProps) {
    const { t } = useLanguage();
  const {
    appUser,
    pathname,
    router,
    lists,
    branches,
    hasModule,
    hasListPermission,
    globalMenus,
    isListsExpanded,
    setIsListsExpanded,
    editingListId,
    setEditingListId,
    editingListName,
    setEditingListName,
    expandedErpModule,
    toggleErpModule,
    isCreateModalOpen,
    setIsCreateModalOpen,
    newListName,
    setNewListName,
    newBranchId,
    setNewBranchId,
    editingList,
    setEditingList,
    editingListForm,
    setEditingListForm,
    upgradeFeature,
    setUpgradeFeature,
    handleUpdateWarehouse,
    handleDeleteList,
    handleCreateList,
    handleSaveListName,
    handleLogout,
    currentViewBranchId,
    setCurrentViewBranchId
  } = useSidebarMenu(onClose)

  const isDragging = dragOffset !== null && dragOffset !== undefined;

  let transformStyle: React.CSSProperties = {};
  if (isDragging) {
    if (!isOpen) {
      // 닫힌 상태에서 열기: -320px(기본값) + dragOffset(0 ~ 320px)
      const currentX = Math.max(-320, Math.min(0, -320 + dragOffset));
      transformStyle = { transform: `translateX(${currentX}px)`, transition: 'none' };
    } else {
      // 열린 상태에서 닫기: 0px + dragOffset(-320px ~ 0px)
      const currentX = Math.max(-320, Math.min(0, dragOffset));
      transformStyle = { transform: `translateX(${currentX}px)`, transition: 'none' };
    }
  }

  return (
    <>
      {/* Mobile Backdrop */}
      {isOpen && (
        <div 
          className="md:hidden fixed inset-0 bg-black/50 backdrop-blur-sm z-40 transition-opacity animate-in fade-in"
          onClick={onClose}
        />
      )}

      {/* Sidebar Container */}
      <aside 
        style={transformStyle}
        className={`
        fixed top-0 left-0 h-screen w-80 bg-white dark:bg-neutral-900 border-r-2 border-neutral-300 dark:border-neutral-750 
        flex flex-col z-40 ${isDragging ? '' : 'transition-transform duration-300 ease-in-out'}
        ${isOpen ? "translate-x-0" : "-translate-x-full"}
      `}>
        {/* Mobile Header */}
        <SidebarMenuHeader
          appUser={appUser}
          onClose={onClose}
        />

        {/* 사용자 프로필 카드 + 알람 센터 */}
        <div className="px-6 py-4 border-b-2 border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-950/50 flex justify-between items-center shrink-0">
          <div className="flex flex-col min-w-0 pr-2">
            {!appUser ? (
              <>
                <div className="text-sm font-bold text-neutral-900 dark:text-white truncate">{t('게스트님')}</div>
                <div className="text-xs text-neutral-500 truncate">{t('COBILONE 운영중입니다')}</div>
              </>
            ) : appUser?.role === 'admin' ? (
              <>
                <div className="text-sm font-bold text-neutral-900 dark:text-white truncate">{t('관리자')}</div>
                <div className="text-xs text-neutral-500 truncate">{t('시스템 관리자 (admin)')}</div>
              </>
            ) : (
              <>
                <div className="text-sm font-bold text-neutral-900 dark:text-white truncate">
                  {appUser?.user_name || '사용자'}&nbsp;
                  {appUser?.rank || (appUser?.role === 'master' ? '대표' : '직원')}
                </div>
                <div className="text-xs text-neutral-500 truncate">
                  {appUser?.company_name || '회사'} ({appUser?.role})
                </div>
              </>
            )}
          </div>
          {appUser && <AlarmCenter />}
        </div>
        
        {/* 🚀 [Phase 12.0] 오프라인 PWA 알림 권한 획득 버튼 (User Gesture 제약 대응) */}
        <div className="px-6 pb-2 bg-neutral-50/50 dark:bg-neutral-950/50 shrink-0">
          <NotificationPermissionTrigger />
        </div>

        {/* 본사/마스터 전용: 데이터 조회 지점 선택 드롭다운 */}
        {appUser && (appUser.role === 'master' || appUser.custom_permissions?.canViewAllBranches) && (
          <div className="px-6 py-3 border-b-2 border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-950/50 shrink-0">
            <label className="block text-xs font-bold text-neutral-500 mb-1">{t('데이터 조회 지점 선택')}</label>
            <select
              value={currentViewBranchId || ''}
              onChange={(e) => setCurrentViewBranchId(e.target.value || null)}
              className="w-full text-sm p-1.5 border border-neutral-200 dark:border-neutral-700 rounded-md bg-white dark:bg-neutral-900 focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="">{t('📊 전체 지점 통합 보기')}</option>
              <option value="HQ">{t('본사 (HQ)')}</option>
              {branches.filter(b => b.id !== '' && b.id !== 'HQ').map(b => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>
        )}

        {/* Navigation list */}
        <Suspense fallback={<div className="p-4 text-center text-sm text-neutral-500">메뉴 로딩 중...</div>}>
          <SidebarMenuList
            appUser={appUser}
            pathname={pathname}
            onClose={onClose}
            lists={lists}
            hasListPermission={hasListPermission}
            isListsExpanded={isListsExpanded}
            setIsListsExpanded={setIsListsExpanded}
            editingListId={editingListId}
            setEditingListId={setEditingListId}
            editingListName={editingListName}
            setEditingListName={setEditingListName}
            handleSaveListName={handleSaveListName}
            setEditingList={setEditingList}
            setEditingListForm={setEditingListForm}
            handleDeleteList={handleDeleteList}
            setIsCreateModalOpen={setIsCreateModalOpen}
            hasModule={hasModule}
            expandedErpModule={expandedErpModule}
            toggleErpModule={toggleErpModule}
            globalMenus={globalMenus}
            setUpgradeFeature={setUpgradeFeature}
            handleLogout={handleLogout}
          />
        </Suspense>
      </aside>

      {/* Upgrade Limit Dialog Prompt */}
      <UpgradePromptModal
        upgradeFeature={upgradeFeature}
        onClose={() => setUpgradeFeature(null)}
        router={router}
      />

      {/* Edit Warehouse Detail Form */}
      <WarehouseEditModal
        editingList={editingList}
        setEditingList={setEditingList}
        editingListForm={editingListForm}
        setEditingListForm={setEditingListForm}
        branches={branches}
        appUser={appUser}
        handleUpdateWarehouse={handleUpdateWarehouse}
      />

      {/* Create Warehouse Form */}
      <WarehouseCreateModal
        isCreateModalOpen={isCreateModalOpen}
        setIsCreateModalOpen={setIsCreateModalOpen}
        newListName={newListName}
        setNewListName={setNewListName}
        newBranchId={newBranchId}
        setNewBranchId={setNewBranchId}
        branches={branches}
        appUser={appUser}
        handleCreateList={handleCreateList}
      />
    </>
  )
}
