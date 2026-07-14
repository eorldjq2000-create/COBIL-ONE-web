"use client"

import React from 'react'
import { X, Building2 } from 'lucide-react'

interface WarehouseCreateModalProps {
  isCreateModalOpen: boolean
  setIsCreateModalOpen: (v: boolean) => void
  newListName: string
  setNewListName: (v: string) => void
  handleCreateList: () => void
}

export default function WarehouseCreateModal({
  isCreateModalOpen,
  setIsCreateModalOpen,
  newListName,
  setNewListName,
  handleCreateList
}: WarehouseCreateModalProps) {
  if (!isCreateModalOpen) return null

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    handleCreateList()
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-white dark:bg-neutral-900 w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden border border-neutral-200 dark:border-neutral-800">
        <div className="flex items-center justify-between p-5 border-b border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-800/30">
          <h3 className="font-bold text-base flex items-center gap-2 text-neutral-800 dark:text-white">
            <Building2 className="w-4 h-4 text-blue-500" />
            새로운 보관 창고 추가
          </h3>
          <button 
            onClick={() => setIsCreateModalOpen(false)} 
            className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors text-neutral-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-bold text-neutral-500">창고 이름 *</label>
            <input 
              required 
              type="text" 
              value={newListName} 
              onChange={e => setNewListName(e.target.value)}
              placeholder="예: 서울 제3창고"
              className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-neutral-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div className="flex gap-2 pt-2">
            <button 
              type="button" 
              onClick={() => setIsCreateModalOpen(false)} 
              className="flex-1 py-2.5 border border-neutral-300 dark:border-neutral-700 rounded-xl text-xs font-bold text-neutral-600 hover:bg-gray-50 transition-colors"
            >
              취소
            </button>
            <button 
              type="submit" 
              className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-md active:scale-95"
            >
              신규 창고 등록
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
