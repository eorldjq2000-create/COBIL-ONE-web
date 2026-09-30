"use client"

import React from 'react'
import { AlertTriangle, X } from 'lucide-react'
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from '@/components/common/ModalPortal';

interface DangerZoneSectionProps {
  appUser: any
  isDeleting: boolean
  isDeleteModalOpen: boolean
  setIsDeleteModalOpen: (v: boolean) => void
  deleteConfirmText: string
  setDeleteConfirmText: (v: string) => void
  handleDeleteClick: () => void
  executeDeleteCompany: () => void

  // 회원 탈퇴 신규 프롭스
  isWithdrawModalOpen: boolean
  setIsWithdrawModalOpen: (v: boolean) => void
  withdrawPassword: string
  setWithdrawPassword: (v: string) => void
  isWithdrawing: boolean
  executeWithdraw: (e: React.FormEvent) => void
}

export default function DangerZoneSection({
  appUser,
  isDeleting,
  isDeleteModalOpen,
  setIsDeleteModalOpen,
  deleteConfirmText,
  setDeleteConfirmText,
  handleDeleteClick,
  executeDeleteCompany,
  isWithdrawModalOpen,
  setIsWithdrawModalOpen,
  withdrawPassword,
  setWithdrawPassword,
  isWithdrawing,
  executeWithdraw
}: DangerZoneSectionProps) {
    const { t } = useLanguage();
  return (
    <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-red-200 dark:border-red-900/50 shadow-sm space-y-6">
      <h2 className="text-xl font-bold mb-2 flex items-center gap-2 text-red-600">
        {t('위험 구역')}</h2>

      {/* 회사 폐업 / 퇴사 섹션 */}
      <div className="flex items-center justify-between p-4 bg-red-50/50 dark:bg-red-900/5 rounded-xl border border-red-100 dark:border-red-900/20">
        <div>
          <h3 className="font-bold text-red-800 dark:text-red-400 text-sm">
            {appUser?.role === "master" ? "회사 폐업 (삭제)" : "회사 나가기 (퇴사)"}
          </h3>
          <p className="text-xs text-red-650/80 dark:text-red-400/80 mt-1">
            {appUser?.role === "master" 
              ? "회사를 폐업 처리하고 모든 소속 직원을 강제 퇴사시킵니다. 이후 개인 모드로 전환됩니다." 
              : "소속된 회사에서 나가며 개인(무소속) 모드로 전환됩니다. 기존 데이터 접근이 불가능해집니다."}
          </p>
        </div>
        <button 
          onClick={handleDeleteClick}
          disabled={isDeleting}
          className="px-4 py-2 bg-red-600 hover:bg-red-700 text-white font-bold rounded-lg transition-colors disabled:opacity-50 text-xs whitespace-nowrap"
        >
          {isDeleting ? "처리 중..." : (appUser?.role === "master" ? "회사 폐업" : "회사 나가기")}
        </button>
      </div>

      {/* 4. 회원 탈퇴 섹션 추가 */}
      <div className="flex items-center justify-between p-4 bg-neutral-50 dark:bg-neutral-950 rounded-xl border border-neutral-200 dark:border-neutral-800">
        <div>
          <h3 className="font-bold text-neutral-800 dark:text-neutral-200 text-sm">
            {t('계정 탈퇴 (서비스 해지)')}</h3>
          <p className="text-xs text-neutral-500 mt-1">
            {t('코빌원 회원 계정을 탈퇴합니다. 모든 개인 식별 정보는 익명화 처리되며 로그인할 수 없게 됩니다.')}</p>
        </div>
        <button 
          onClick={() => setIsWithdrawModalOpen(true)}
          disabled={isWithdrawing}
          className="px-4 py-2 border border-red-200 dark:border-red-900/50 hover:bg-red-50 dark:hover:bg-red-950 text-red-600 font-bold rounded-lg transition-colors disabled:opacity-50 text-xs whitespace-nowrap"
        >
          {isWithdrawing ? "탈퇴 중..." : "계정 탈퇴"}
        </button>
      </div>

      {/* Delete Confirmation Modal for Master */}
      {isDeleteModalOpen && (
        <ModalPortal>
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-2xl p-6 shadow-xl animate-in zoom-in-95 duration-200 border border-red-200 dark:border-red-900">
            <div className="flex items-center gap-3 text-red-600 mb-4">
              <AlertTriangle className="w-8 h-8" />
              <h3 className="text-xl font-bold text-neutral-900 dark:text-white">{t('대표자 계정 삭제 경고')}</h3>
            </div>
            
            <p className="text-neutral-600 dark:text-neutral-400 mb-4">
              {t('대표자 계정을 삭제하시면')}<strong>{t('회사 데이터 및 모든 직원의 접근 권한이 상실')}</strong>{t('되며, 절대 복구할 수 없습니다.')}</p>
            
            <div className="mb-6 bg-red-50 dark:bg-red-900/20 p-4 rounded-xl border border-red-100 dark:border-red-900/30">
              <label htmlFor="dangerzonesection-input-1" className="block text-sm font-bold text-red-800 dark:text-red-400 mb-2">
                {t('진행하시려면 아래 입력창에')}<span className="bg-white dark:bg-black px-1 rounded select-all text-neutral-900 dark:text-white font-bold">{t('삭제하겠습니다')}</span> {t('라고 정확히 입력해주세요.')}</label>
              <input id="dangerzonesection-input-1" 
                type="text" 
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                placeholder={t('삭제하겠습니다')}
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
                {t('취소')}</button>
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
        </ModalPortal>
      )}

      {/* Withdraw Modal for User */}
      {isWithdrawModalOpen && (
        <ModalPortal>
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-2xl p-6 shadow-xl animate-in zoom-in-95 duration-200 border border-neutral-200 dark:border-neutral-800">
            <div className="flex items-center gap-3 text-red-600 mb-4">
              <AlertTriangle className="w-8 h-8" />
              <h3 className="text-xl font-bold text-neutral-900 dark:text-white">{t('계정 탈퇴')}</h3>
            </div>
            
            <p className="text-xs text-neutral-600 dark:text-neutral-400 mb-4 leading-relaxed">
              {t('탈퇴 시 계정 정보는 절대 복구할 수 없으며, 모든 개인 식별 정보는 관련 법령 기준에 따라 안전하게 **익명화(논리 삭제)** 처리되어 이메일을 통한 로그인이 영구 불가능해집니다.')}</p>

            <form onSubmit={executeWithdraw} className="space-y-4">
              <div className="bg-red-50 dark:bg-red-900/10 p-4 rounded-xl border border-red-100 dark:border-red-900/20">
                <label htmlFor="dangerzonesection-input-2" className="block text-xs font-bold text-red-800 dark:text-red-400 mb-2">
                  {t('본인 확인 및 탈퇴 동의를 위해 비밀번호를 입력해 주세요.')}</label>
                <input id="dangerzonesection-input-2" 
                  type="password" 
                  value={withdrawPassword}
                  onChange={(e) => setWithdrawPassword(e.target.value)}
                  placeholder={t('현재 비밀번호를 입력해주세요')}
                  required
                  className="w-full p-2.5 text-xs border border-red-300 dark:border-red-950 rounded-lg bg-white dark:bg-black text-neutral-900 dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-red-500"
                />
              </div>
              
              <div className="flex justify-end gap-2">
                <button 
                  type="button"
                  onClick={() => {
                    setIsWithdrawModalOpen(false)
                    setWithdrawPassword("")
                  }}
                  disabled={isWithdrawing}
                  className="px-4 py-2 text-xs font-medium text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-850 rounded-lg transition-colors"
                >
                  {t('취소')}</button>
                <button 
                  type="submit" 
                  disabled={isWithdrawing || !withdrawPassword}
                  className="px-4 py-2 text-xs font-medium bg-red-600 text-white rounded-lg hover:bg-red-700 disabled:opacity-50 transition-colors"
                >
                  {isWithdrawing ? "탈퇴 처리 중..." : "확인 및 탈퇴"}
                </button>
              </div>
            </form>
          </div>
        </div>
        </ModalPortal>
      )}
    </section>
  )
}
