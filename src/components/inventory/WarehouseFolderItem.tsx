"use client"

import React from 'react'
import { FolderClosed, Edit2, Trash2, Save, X } from 'lucide-react'
import { Folder } from "@/hooks/useWarehouseDetail"
import { useLanguage } from "@/contexts/LanguageContext"

interface WarehouseFolderItemProps {
  folder: Folder
  selectedFolderId: string
  setSelectedFolderId: (v: string) => void
  draggedOverFolderId: string | null
  setDraggedOverFolderId: (v: string | null) => void
  editingFolderId: string | null
  setEditingFolderId: (v: string | null) => void
  editingFolderName: string
  setEditingFolderName: (v: string) => void
  handleDrop: (e: React.DragEvent, folderId: string) => void
  handleSaveFolderName: (folderId: string) => void
  setDeletingFolder: (f: Folder) => void
}

export function WarehouseFolderItem({
  folder,
  selectedFolderId,
  setSelectedFolderId,
  draggedOverFolderId,
  setDraggedOverFolderId,
  editingFolderId,
  setEditingFolderId,
  editingFolderName,
  setEditingFolderName,
  handleDrop,
  handleSaveFolderName,
  setDeletingFolder
}: WarehouseFolderItemProps) {
  const { t } = useLanguage();

  return (
    <div 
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
}
