"use client"

import React from 'react'
import { useSidebarMenu } from "@/hooks/useSidebarMenu"
import AlarmCenter from "./AlarmCenter"

import SidebarMenuHeader from "./sidebar/SidebarMenuHeader"
import SidebarMenuList from "./sidebar/SidebarMenuList"
import UpgradePromptModal from "./sidebar/UpgradePromptModal"
import WarehouseEditModal from "./sidebar/WarehouseEditModal"
import WarehouseCreateModal from "./sidebar/WarehouseCreateModal"

interface SidebarProps {
  isOpen: boolean
  onClose: () => void
}

export default function Sidebar({ isOpen, onClose }: SidebarProps) {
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
    handleLogout
  } = useSidebarMenu(onClose)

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
      <aside className={`
        fixed top-0 left-0 h-screen w-72 bg-white dark:bg-neutral-900 border-r border-neutral-200 dark:border-neutral-800 
        flex flex-col z-40 transition-transform duration-300 ease-in-out
        ${isOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"}
      `}>
        {/* Mobile Header */}
        <SidebarMenuHeader
          appUser={appUser}
          onClose={onClose}
        />

        {/* Alarm center and branch switcher */}
        <div className="px-6 py-4 flex items-center justify-between border-b border-neutral-100 dark:border-neutral-850 shrink-0">
          <AlarmCenter />
        </div>

        {/* Navigation list */}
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
        handleCreateList={handleCreateList}
      />
    </>
  )
}
