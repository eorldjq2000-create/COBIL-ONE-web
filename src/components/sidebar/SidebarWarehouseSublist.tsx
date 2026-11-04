"use client"

import React from "react"
import Link from "next/link"
import { useParams } from "next/navigation"
import { ChevronDown, ChevronRight, Edit2, Trash2, Plus } from "lucide-react"
import { isHqBranch } from "@/lib/branch/isHqBranch"

interface SidebarWarehouseSublistProps {
  isListsExpanded: boolean
  setIsListsExpanded: (v: boolean) => void
  lists: any[]
  editingListId: string | null
  editingListName: string
  setEditingListName: (v: string) => void
  handleSaveListName: (id: string) => void
  setEditingListId: (v: string | null) => void
  handleDeleteList: (id: string, name: string) => void
  hasListPermission: boolean
  setIsCreateModalOpen: (v: boolean) => void
  pathname: string
  onClose: () => void
  t: (key: string) => string
}

export function SidebarWarehouseSublist({
  isListsExpanded,
  setIsListsExpanded,
  lists,
  editingListId,
  editingListName,
  setEditingListName,
  handleSaveListName,
  setEditingListId,
  handleDeleteList,
  hasListPermission,
  setIsCreateModalOpen,
  pathname,
  onClose,
  t
}: SidebarWarehouseSublistProps) {
  const lang = (useParams()?.lang as string) || "ko"
  return (
    <div className="pt-2 mt-2 border-t border-neutral-100 dark:border-neutral-800">
      <button
        onClick={(e) => {
          e.stopPropagation()
          setIsListsExpanded(!isListsExpanded)
        }}
        className="flex items-center justify-between w-full px-3 py-2 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-400 transition-colors"
      >
        <span className="text-xs font-bold tracking-wider">{t('wh.individualLists')}</span>
        {isListsExpanded ? <ChevronDown className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
      </button>

      {isListsExpanded && (
        <div className="mt-1 space-y-1 border-l border-neutral-200 dark:border-neutral-800 ml-3 pl-1">
          {lists.map(list => (
            <div key={list.list_id} className="group flex items-center justify-between gap-1.5">
              {editingListId === list.list_id ? (
                <div className="flex-1 flex gap-1 p-1 bg-neutral-50 rounded-lg ml-2">
                  <input 
                    autoFocus
                    type="text" 
                    value={editingListName}
                    onChange={e => setEditingListName(e.target.value)}
                    onKeyDown={e => e.key === 'Enter' && handleSaveListName(list.list_id)}
                    className="flex-1 px-2 py-1 text-xs border rounded focus:outline-none text-neutral-850 dark:text-white"
                  />
                  <button onClick={() => handleSaveListName(list.list_id)} className="p-1 text-blue-600 hover:bg-blue-100 rounded text-xs font-bold">{t('common.save')}</button>
                </div>
              ) : (
                <>
                  <Link 
                    href={`/${lang}/warehouse/lists/${list.list_id}`}
                    prefetch={false}
                    onClick={onClose}
                    className={`flex-1 flex items-center text-sm py-1.5 px-3 rounded-lg truncate transition-colors ${
                      pathname === `/warehouse/lists/${list.list_id}` 
                        ? "bg-blue-50/70 text-blue-600 dark:bg-blue-900/10 font-bold" 
                        : "text-neutral-500 hover:text-neutral-800 dark:text-neutral-400 dark:hover:text-neutral-200"
                    }`}
                  >
                    <span className="text-xs opacity-70 font-normal mr-1.5 shrink-0">
                      [{isHqBranch(list.branch_id) ? t('본사') : list.branch_id || t('공용')}]
                    </span>
                    <span className="truncate">{list.list_name}</span>
                  </Link>
                  {hasListPermission && (
                    <div className="flex gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity pr-1">
                      <button 
                        onClick={(e) => {
                          e.stopPropagation()
                          setEditingListId(list.list_id)
                          setEditingListName(list.list_name)
                        }}
                        className="p-1 text-neutral-400 hover:text-blue-600 hover:bg-neutral-100 rounded-md transition-colors"
                      >
                        <Edit2 className="w-3 h-3" />
                      </button>
                      <button 
                        onClick={(e) => {
                          e.stopPropagation()
                          handleDeleteList(list.list_id, list.list_name)
                        }}
                        className="p-1 text-neutral-400 hover:text-red-500 hover:bg-neutral-100 rounded-md transition-colors"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          ))}
          
          {lists.length === 0 && (
            <p className="text-xs text-neutral-400 italic py-1 pl-3">{t('wh.noListsCreated')}</p>
          )}

          {hasListPermission && (
            <button 
              onClick={() => setIsCreateModalOpen(true)}
              className="flex items-center gap-1.5 w-full pl-3 py-1.5 mt-1 text-xs font-bold text-blue-600 hover:text-blue-700 transition-colors"
            >
              <Plus className="w-3 h-3" />
              <span>{t('wh.addWarehouse')}</span>
            </button>
          )}
        </div>
      )}
    </div>
  )
}
