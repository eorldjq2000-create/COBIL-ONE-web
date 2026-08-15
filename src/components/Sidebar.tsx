"use client"

import React, { Suspense } from 'react'
import { useSidebarMenu } from "@/hooks/useSidebarMenu"
import SidebarMenuHeader from "./sidebar/SidebarMenuHeader"
import SidebarMenuList from "./sidebar/SidebarMenuList"
import SidebarUserProfile from "./sidebar/SidebarUserProfile"
import UpgradePromptModal from "./sidebar/UpgradePromptModal"
import WarehouseEditModal from "./sidebar/WarehouseEditModal"
import WarehouseCreateModal from "./sidebar/WarehouseCreateModal"

interface SidebarProps {
  isOpen: boolean
  onClose: () => void
  dragOffset?: number | null
}

export default function Sidebar({ isOpen, onClose, dragOffset = null }: SidebarProps) {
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
    setCurrentViewBranchId,
  } = useSidebarMenu(onClose)

  const isDragging = dragOffset !== null && dragOffset !== undefined;

  let transformStyle: React.CSSProperties = {};
  if (isDragging) {
    if (!isOpen) {
      const currentX = Math.max(-320, Math.min(0, -320 + dragOffset));
      transformStyle = { transform: `translateX(${currentX}px)`, transition: 'none' };
    } else {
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
      `}
      >
        {/* Mobile Header */}
        <SidebarMenuHeader appUser={appUser} onClose={onClose} />

        {/* User Profile & Branch Selector */}
        <SidebarUserProfile
          appUser={appUser}
          branches={branches}
          currentViewBranchId={currentViewBranchId}
          setCurrentViewBranchId={setCurrentViewBranchId}
        />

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
