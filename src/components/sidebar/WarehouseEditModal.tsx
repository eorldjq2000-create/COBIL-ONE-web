"use client"

import React from 'react'
import { X, Building2 } from 'lucide-react'
import { InventoryList } from "@/hooks/useSidebarMenu"
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";

interface WarehouseEditModalProps {
  editingList: InventoryList | null
  setEditingList: (v: InventoryList | null) => void
  editingListForm: { name: string, branch_id: string }
  setEditingListForm: React.Dispatch<React.SetStateAction<{ name: string, branch_id: string }>>
  branches: { id: string, name: string }[]
  appUser: any
  handleUpdateWarehouse: (e: React.FormEvent) => void
}

export default function WarehouseEditModal({
  editingList,
  setEditingList,
  editingListForm,
  setEditingListForm,
  branches,
  appUser,
  handleUpdateWarehouse
}: WarehouseEditModalProps) {
    const { t } = useLanguage();
  if (!editingList) return null

  const isHQAuth = appUser?.role === 'master' || appUser?.custom_permissions?.canViewAllBranches

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-white dark:bg-neutral-900 w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden border border-neutral-200 dark:border-neutral-800">
        <div className="flex items-center justify-between p-5 border-b border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-800/30">
          <h3 className="font-bold text-base flex items-center gap-2 text-neutral-800 dark:text-white">
            <Building2 className="w-4 h-4 text-blue-500" />
            {t('창고 상세 설정 수정')}</h3>
          <button 
            onClick={() => setEditingList(null)} 
            className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors text-neutral-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleUpdateWarehouse} className="p-5 space-y-4">
          <div className="space-y-1">
            <label htmlFor="warehouseeditmodal-input-1" className="text-xs font-bold text-neutral-500">{t('창고명 *')}</label>
            <input id="warehouseeditmodal-input-1" 
              required 
              type="text" 
              value={editingListForm.name} 
              onChange={e => setEditingListForm(f => ({ ...f, name: e.target.value }))}
              placeholder={t('예: 경기 1물류창고')}
              className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-neutral-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="warehouseeditmodal-select-101" className="text-xs font-bold text-neutral-500 block">{t('매핑 지점 지정')}</label>
            {isHQAuth ? (
              <select id="warehouseeditmodal-select-101" 
                value={editingListForm.branch_id || ''} 
                onChange={e => setEditingListForm(f => ({ ...f, branch_id: e.target.value }))}
                className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value="">{t('-- 없음 (공용 창고) --')}</option>
                <option value="본사">{t('본사 (본사 전용)')}</option>
                {branches.map(b => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            ) : (
              <div className="p-2 border rounded-lg bg-neutral-50 dark:bg-neutral-950 text-xs text-neutral-500">
                {t('본사 소속 마스터만 창고 매핑 지점을 수정할 수 있습니다.')}</div>
            )}
            <p className="text-[10px] text-neutral-400 mt-1 pl-1">{t('* 매핑된 지점의 작업자들만 이 창고를 볼 수 있습니다.')}</p>
          </div>

          <div className="flex gap-2 pt-2">
            <button 
              type="button" 
              onClick={() => setEditingList(null)} 
              className="flex-1 py-2.5 border border-neutral-300 dark:border-neutral-700 rounded-xl text-xs font-bold text-neutral-600 hover:bg-neutral-50 transition-colors"
            >
              {t('취소')}</button>
            <button 
              type="submit" 
              className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-md active:scale-95"
            >
              {t('상세내역 변경 저장')}</button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  )
}
