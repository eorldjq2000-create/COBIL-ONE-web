"use client"

import React from 'react'
import { AlertTriangle } from 'lucide-react'

interface CobilDangerZoneSectionProps {
  appUser: any
  isDeleting: boolean
  isDeleteModalOpen: boolean
  setIsDeleteModalOpen: (v: boolean) => void
  deleteConfirmText: string
  setDeleteConfirmText: (v: string) => void
  handleDeleteClick: () => void
  executeDeleteCompany: () => void
}

export default function CobilDangerZoneSection({
  appUser,
  isDeleting,
  isDeleteModalOpen,
  setIsDeleteModalOpen,
  deleteConfirmText,
  setDeleteConfirmText,
  handleDeleteClick,
  executeDeleteCompany
}: CobilDangerZoneSectionProps) {
  return (
    <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-red-200 dark:border-red-900/50 shadow-sm">
      <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-red-600">
        위험 구역
      </h2>
      <div className="flex items-center justify-between p-4 bg-red-50 dark:bg-red-900/10 rounded-xl border border-red-100 dark:border-red-900/30">
        <div>
          <h3 className="font-bold text-red-800 dark:text-red-400">
            {appUser?.role === "master" ? "회사 폐업 (삭제)" : "회사 나가기 (퇴사)"}
          </h3>
          <p className="text-sm text-red-600/80 dark:text-red-400/80 mt-1">
            {appUser?.role === "master" 
              ? "회사를 폐업 처리하고 모든 소속 직원을 강제 퇴사시킵니다. 이후 개인 모드로 전환됩니다." 
              : "소속된 회사에서 나가며 개인(무소속) 모드로 전환됩니다. 기존 데이터 접근이 불가능해집니다."}
          </p>
        </div>
        <button 
          onClick={handleDeleteClick}
          disabled={isDeleting}
          className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-bold rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
        >
          {isDeleting ? "처리 중..." : (appUser?.role === "master" ? "회사 폐업" : "회사 나가기")}
        </button>
      </div>

      {/* Delete Confirmation Modal for Master */}
      {isDeleteModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-2xl p-6 shadow-xl animate-in zoom-in-95 duration-200 border border-red-200 dark:border-red-900">
            <div className="flex items-center gap-3 text-red-600 mb-4">
              <AlertTriangle className="w-8 h-8" />
              <h3 className="text-xl font-bold text-neutral-900 dark:text-white">대표자 계정 삭제 경고</h3>
            </div>
            
            <p className="text-neutral-600 dark:text-neutral-400 mb-4">
              대표자 계정을 삭제하시면 <strong>회사 데이터 및 모든 직원의 접근 권한이 상실</strong>되며, 절대 복구할 수 없습니다.
            </p>
            
            <div className="mb-6 bg-red-50 dark:bg-red-900/20 p-4 rounded-xl border border-red-100 dark:border-red-900/30">
              <label htmlFor="delete-confirm-input" className="block text-sm font-bold text-red-800 dark:text-red-400 mb-2">
                진행하시려면 아래 입력창에 <span className="bg-white dark:bg-black px-1 rounded select-all text-neutral-900 dark:text-white font-bold">삭제하겠습니다</span> 라고 정확히 입력해주세요.
              </label>
              <input 
                id="delete-confirm-input"
                type="text" 
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder="삭제하겠습니다"
                className="w-full p-3 border border-red-300 dark:border-red-855 rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-red-500"
              />
            </div>
            
            <div className="flex justify-end gap-2">
              <button 
                onClick={() => {
                  setIsDeleteModalOpen(false)
                  setDeleteConfirmText("")
                }}
                disabled={isDeleting}
                className="px-4 py-2 font-medium text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors"
              >
                취소
              </button>
              <button 
                onClick={executeDeleteCompany} 
                disabled={deleteConfirmText !== "삭제하겠습니다" || isDeleting}
                className="px-4 py-2 font-medium bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 transition-colors"
              >
                {isDeleting ? "폐업 중..." : "폐업 처리"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
