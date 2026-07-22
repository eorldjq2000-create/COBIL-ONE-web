"use client"

import React from 'react'
import { LayoutGrid, FolderClosed, Edit2, Trash2, Save, X, Plus } from 'lucide-react'
import { Folder } from "@/hooks/useWarehouseDetail"
import { useLanguage } from "@/contexts/LanguageContext";

interface WarehouseFolderListProps {
  folders: Folder[]
  selectedFolderId: string
  setSelectedFolderId: (v: string) => void
  draggedOverFolderId: string | null
  setDraggedOverFolderId: (v: string | null) => void
  editingFolderId: string | null
  setEditingFolderId: (v: string | null) => void
  editingFolderName: string
  setEditingFolderName: (v: string) => void
  isAddingFolder: boolean
  setIsAddingFolder: (v: boolean) => void
  newFolderName: string
  setNewFolderName: (v: string) => void
  newFolderType: "GENERAL" | "CONSUMABLE"
  setNewFolderType: (v: "GENERAL" | "CONSUMABLE") => void
  generalFolders: Folder[]
  consumableFolders: Folder[]
  handleAddFolder: () => void
  handleDrop: (e: React.DragEvent, folderId: string) => void
  handleSaveFolderName: (folderId: string) => void
  setDeletingFolder: (f: Folder) => void
}

export default function WarehouseFolderList({
  folders,
  selectedFolderId,
  setSelectedFolderId,
  draggedOverFolderId,
  setDraggedOverFolderId,
  editingFolderId,
  setEditingFolderId,
  editingFolderName,
  setEditingFolderName,
  isAddingFolder,
  setIsAddingFolder,
  newFolderName,
  setNewFolderName,
  newFolderType,
  setNewFolderType,
  generalFolders,
  consumableFolders,
  handleAddFolder,
  handleDrop,
  handleSaveFolderName,
  setDeletingFolder
}: WarehouseFolderListProps) {
    const { t } = useLanguage();

  const renderFolderItem = (folder: Folder) => (
    <div 
      key={folder.folder_id} 
      className={`group flex items-center justify-between w-full p-2 rounded-xl transition-all border ${
        selectedFolderId === folder.folder_id 
          ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-200 dark:border-blue-800/50 shadow-sm' 
          : draggedOverFolderId === folder.folder_id
            ? 'bg-blue-100 dark:bg-blue-900/50 border-blue-400 dark:border-blue-500 border-dashed border-2'
            : 'hover:bg-neutral-100 dark:hover:bg-neutral-800/50 border-transparent'
      }`}
    >
      {editingFolderId === folder.folder_id ? (
        <div className="flex items-center gap-2 w-full px-2">
          <input 
            autoFocus
            type="text" 
            value={editingFolderName}
            onChange={e => setEditingFolderName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && handleSaveFolderName(folder.folder_id)}
            className="flex-1 min-w-0 p-1.5 text-sm bg-white dark:bg-neutral-950 border border-blue-500 rounded focus:outline-none text-neutral-800 dark:text-white"
          />
          <button onClick={() => handleSaveFolderName(folder.folder_id)} className="p-1.5 text-blue-600 hover:bg-blue-100 dark:hover:bg-blue-900/40 rounded transition-colors">
            <Save className="w-4 h-4" />
          </button>
          <button onClick={() => setEditingFolderId(null)} className="p-1.5 text-neutral-500 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <>
          <button 
            className="flex items-center gap-3 flex-1 text-left truncate px-2 py-1"
            onClick={() => setSelectedFolderId(folder.folder_id)}
            onDragOver={(e) => { e.preventDefault(); setDraggedOverFolderId(folder.folder_id); }}
            onDragLeave={() => setDraggedOverFolderId(null)}
            onDrop={(e) => handleDrop(e, folder.folder_id)}
          >
            <FolderClosed className={`w-5 h-5 shrink-0 ${selectedFolderId === folder.folder_id ? 'text-blue-600 dark:text-blue-400' : 'text-neutral-500 dark:text-neutral-400'}`} />
            <span className={`truncate font-medium ${selectedFolderId === folder.folder_id ? 'text-blue-700 dark:text-blue-400' : 'text-neutral-600 dark:text-neutral-400'}`}>
              {folder.folder_name}
            </span>
          </button>
          <div className="flex items-center gap-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity" style={{ opacity: selectedFolderId === folder.folder_id ? 1 : undefined }}>
            <button 
              onClick={() => { setEditingFolderId(folder.folder_id); setEditingFolderName(folder.folder_name); }} 
              className="p-1.5 text-neutral-400 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-md transition-colors"
              title={t('수정')}
            >
              <Edit2 className="w-4 h-4" />
            </button>
            <button 
              onClick={() => setDeletingFolder(folder)} 
              className="p-1.5 text-neutral-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-md transition-colors"
              title={t('삭제')}
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        </>
      )}
    </div>
  )

  return (
    <aside className="w-full md:w-64 flex flex-row md:flex-col gap-2 shrink-0 overflow-x-auto md:overflow-y-auto pb-2 md:pr-2 md:pb-20 no-scrollbar items-center md:items-stretch">
      <button 
        onClick={() => setSelectedFolderId("all")}
        onDragOver={(e) => { e.preventDefault(); setDraggedOverFolderId("all"); }}
        onDragLeave={() => setDraggedOverFolderId(null)}
        onDrop={(e) => handleDrop(e, "all")}
        className={`flex items-center gap-2 md:gap-3 px-4 py-2 md:px-3 md:py-3 rounded-full md:rounded-xl transition-all shrink-0 md:w-full ${
          selectedFolderId === "all" 
            ? 'bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-400 font-bold border border-blue-200 dark:border-blue-800/50 shadow-sm' 
            : draggedOverFolderId === "all"
              ? 'bg-blue-100 dark:bg-blue-900/50 border-2 border-dashed border-blue-400 dark:border-blue-500 text-blue-700 dark:text-blue-300'
              : 'bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 md:bg-transparent md:border-transparent hover:bg-neutral-100 dark:hover:bg-neutral-800/50 text-neutral-600 dark:text-neutral-400 font-medium'
        }`}
      >
        <LayoutGrid className="w-4 h-4 md:w-5 md:h-5 shrink-0" />
        <span className="whitespace-nowrap text-sm md:text-base">{t('전체 자재 보기')}</span>
      </button>

      <div className="hidden md:block my-2 border-t border-neutral-200 dark:border-neutral-800"></div>

      <div className="flex flex-row md:flex-col gap-2 md:gap-4 md:space-y-4 shrink-0">
        <div className="flex flex-row md:flex-col gap-2 md:gap-0 items-center md:items-stretch">
          <div className="hidden md:flex text-xs font-semibold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider pl-3 mb-2 items-center justify-between">
            {t('일반 자재')}<span className="bg-neutral-100 dark:bg-neutral-800 text-neutral-500 px-2 py-0.5 rounded-full text-[10px]">{generalFolders.length}</span>
          </div>
          <div className="flex flex-row md:flex-col gap-2 md:gap-1 md:space-y-1">
            {generalFolders.map(folder => (
              <div key={folder.folder_id} className="shrink-0 md:w-full min-w-[120px] md:min-w-0">
                {renderFolderItem(folder)}
              </div>
            ))}
            {generalFolders.length === 0 && (
              <div className="hidden md:block px-3 py-2 text-sm text-neutral-400 dark:text-neutral-500 italic">{t('폴더가 없습니다.')}</div>
            )}
          </div>
        </div>

        <div className="flex flex-row md:flex-col gap-2 md:gap-0 items-center md:items-stretch">
          <div className="hidden md:flex text-xs font-semibold text-neutral-400 dark:text-neutral-500 uppercase tracking-wider pl-3 mb-2 items-center justify-between">
            {t('소모품 (유통기한)')}<span className="bg-neutral-100 dark:bg-neutral-800 text-neutral-500 px-2 py-0.5 rounded-full text-[10px]">{consumableFolders.length}</span>
          </div>
          <div className="flex flex-row md:flex-col gap-2 md:gap-1 md:space-y-1">
            {consumableFolders.map(folder => (
              <div key={folder.folder_id} className="shrink-0 md:w-full min-w-[120px] md:min-w-0">
                {renderFolderItem(folder)}
              </div>
            ))}
            {consumableFolders.length === 0 && (
              <div className="hidden md:block px-3 py-2 text-sm text-neutral-400 dark:text-neutral-500 italic">{t('폴더가 없습니다.')}</div>
            )}
          </div>
        </div>
        
        {isAddingFolder ? (
          <div className="flex flex-col gap-2 p-3 mt-0 md:mt-2 bg-neutral-50 dark:bg-neutral-900 rounded-xl border border-neutral-200 dark:border-neutral-800 shrink-0 w-[200px] md:w-full">
            <input 
              autoFocus
              type="text" 
              value={newFolderName}
              onChange={e => setNewFolderName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && handleAddFolder()}
              placeholder={t('폴더 이름...')}
              className="w-full p-2 text-sm bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-blue-500 text-neutral-850 dark:text-white"
            />
            <select 
              value={newFolderType}
              onChange={e => setNewFolderType(e.target.value as "GENERAL" | "CONSUMABLE")}
              className="w-full p-2 text-sm bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 rounded-lg focus:outline-none focus:border-blue-500 text-neutral-850 dark:text-white"
            >
              <option value="GENERAL">{t('일반 자재')}</option>
              <option value="CONSUMABLE">{t('소모품')}</option>
            </select>
            <div className="flex gap-2">
              <button onClick={() => setIsAddingFolder(false)} className="flex-1 p-2 text-sm text-neutral-600 bg-neutral-200 dark:bg-neutral-800 dark:text-neutral-300 rounded-lg hover:bg-neutral-300 dark:hover:bg-neutral-700">{t('취소')}</button>
              <button onClick={handleAddFolder} className="flex-1 p-2 text-sm text-white bg-blue-600 rounded-lg hover:bg-blue-700 font-medium">{t('추가')}</button>
            </div>
          </div>
        ) : (
          <button 
            onClick={() => setIsAddingFolder(true)}
            className="flex items-center justify-center md:justify-start gap-2 md:gap-3 px-4 py-2 md:p-3 mt-0 md:mt-2 rounded-full md:rounded-xl border border-dashed border-neutral-300 dark:border-neutral-700 text-neutral-500 hover:bg-neutral-50 dark:hover:bg-neutral-800/50 transition-colors shrink-0"
          >
            <Plus className="w-4 h-4 md:w-5 md:h-5" />
            <span className="whitespace-nowrap text-sm md:text-base">{t('새 폴더 추가')}</span>
          </button>
        )}
      </div>
    </aside>
  )
}
