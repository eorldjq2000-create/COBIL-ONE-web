"use client"

import React from 'react'
import { X, Building2 } from 'lucide-react'
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";
import { isHqBranch } from "@/lib/branch/isHqBranch";
import { HQ_BRANCH_UID, COMMON_BRANCH } from "@/lib/branch/branchScope";

interface WarehouseCreateModalProps {
  isCreateModalOpen: boolean
  setIsCreateModalOpen: (v: boolean) => void
  newListName: string
  setNewListName: (v: string) => void
  newBranchId: string
  setNewBranchId: (v: string) => void
  branches: { id: string, name: string }[]
  appUser: any
  handleCreateList: () => void
}

export default function WarehouseCreateModal({
  isCreateModalOpen,
  setIsCreateModalOpen,
  newListName,
  setNewListName,
  newBranchId,
  setNewBranchId,
  branches,
  appUser,
  handleCreateList
}: WarehouseCreateModalProps) {
    const { t } = useLanguage();
  if (!isCreateModalOpen) return null

  const isHQAuth = appUser?.role === 'master' || appUser?.role === 'admin' || isHqBranch(appUser?.branch_uid || appUser?.branch) || appUser?.custom_permissions?.canViewAllBranches

  // 모달이 열릴 때 지사 사원은 자기 지점으로 강제 세팅
  React.useEffect(() => {
    if (!isHQAuth && (appUser?.branch_uid || appUser?.branch)) {
      setNewBranchId(appUser?.branch_uid || appUser.branch)
    } else {
      setNewBranchId(COMMON_BRANCH) // 본사는 기본 공용(공통)창고
    }
  }, [isHQAuth, appUser, setNewBranchId])

  const [capacityPallets, setCapacityPallets] = React.useState<string>('')

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    handleCreateList()
  }

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-white dark:bg-neutral-900 w-full max-w-sm rounded-2xl shadow-2xl overflow-hidden border border-neutral-200 dark:border-neutral-800 animate-in fade-in zoom-in-95 duration-200">
        <div className="flex items-center justify-between p-5 border-b border-neutral-100 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-800/30">
          <h3 className="font-bold text-base flex items-center gap-2 text-neutral-800 dark:text-white">
            <Building2 className="w-4 h-4 text-blue-500" />
            {t('새로운 보관 창고 추가')}</h3>
          <button 
            onClick={() => setIsCreateModalOpen(false)} 
            className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors text-neutral-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1">
            <label htmlFor="warehousecreatemodal-input-1" className="text-xs font-bold text-neutral-500">{t('창고 이름 *')}</label>
            <input id="warehousecreatemodal-input-1" 
              required 
              type="text" 
              value={newListName} 
              onChange={e => setNewListName(e.target.value)}
              placeholder={t('예: 서울 제3창고')}
              className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-neutral-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="warehousecreatemodal-input-capacity" className="text-xs font-bold text-neutral-500">
              {t('warehouse.capacity.field') || '최대 파렛트 수'}
            </label>
            <input
              id="warehousecreatemodal-input-capacity"
              type="number"
              min="0"
              value={capacityPallets}
              onChange={e => setCapacityPallets(e.target.value)}
              placeholder={t('예: 100') || '예: 100'}
              className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-neutral-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="warehousecreatemodal-select-101" className="text-xs font-bold text-neutral-500 block">{t('매핑 지점 지정')}</label>
            {isHQAuth ? (
              <select id="warehousecreatemodal-select-101" 
                value={newBranchId} 
                onChange={e => setNewBranchId(e.target.value)}
                className="w-full px-3 py-2 border border-neutral-300 dark:border-neutral-700 rounded-lg text-sm bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-blue-500"
              >
                <option value={COMMON_BRANCH}>{t('-- 없음 (공용 창고) --')}</option>
                <option value={HQ_BRANCH_UID}>{t('본사 (본사 전용)')}</option>
                {branches.map(b => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            ) : (
              <div className="px-3 py-2 border border-neutral-200 dark:border-neutral-800 rounded-lg bg-neutral-50 dark:bg-neutral-950 text-xs font-bold text-neutral-600 dark:text-neutral-450">
                {t('소속 지점 자동 지정: [')}{appUser?.branch_uid || appUser?.branch || "미확인 지사"}]
              </div>
            )}
            <p className="text-[10px] text-neutral-400 mt-1 pl-1">
              {t('* 공용 창고는 모든 사용자가 볼 수 있고, 특정 지점을 매핑하면 해당 지점 소속 직원들만 볼 수 있습니다. (본사는 전부 확인 가능)')}</p>
          </div>

          <div className="flex gap-2 pt-2">
            <button 
              type="button" 
              onClick={() => setIsCreateModalOpen(false)} 
              className="flex-1 py-2.5 border border-neutral-300 dark:border-neutral-700 rounded-xl text-xs font-bold text-neutral-600 dark:text-neutral-400 hover:bg-gray-50 dark:hover:bg-neutral-800 transition-colors"
            >
              {t('취소')}</button>
            <button 
              type="submit" 
              className="flex-1 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold transition-all shadow-md active:scale-95"
            >
              {t('신규 창고 등록')}</button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  )
}
