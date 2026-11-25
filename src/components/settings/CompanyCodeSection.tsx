"use client"

import React from 'react'
import { Building2, Lock, ChevronRight, Check, Copy } from 'lucide-react'
import { useLanguage } from "@/contexts/LanguageContext";
import { isLocalInstallMode } from "@/lib/local/localMode";

interface CompanyCodeSectionProps {
  appUser: any
  copied: boolean
  handleCopyCode: () => void
  router: any
}

export default function CompanyCodeSection({
  appUser,
  copied,
  handleCopyCode,
  router
}: CompanyCodeSectionProps) {
  const { t } = useLanguage();
  if (appUser?.role !== "master" || appUser?.planType === "PERSONAL") return null

  return (
    <section className="bg-white dark:bg-neutral-900 p-6 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm">
      <h2 className="text-xl font-bold mb-4 flex items-center gap-2 text-neutral-900 dark:text-white">
        <Building2 className="w-5 h-5 text-blue-500" />
        {t('회사 정보 및 식별 코드')}
      </h2>
      <div className="bg-neutral-50 dark:bg-neutral-950 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 space-y-4">
        <p className="text-neutral-600 dark:text-neutral-400 text-sm">
          {t('직원들이 회원가입 시 아래의')}<strong>{t('회사 식별 코드')}</strong>{t('를 입력하면, 자동으로 같은 회사 작업 공간에 연결됩니다. 코드를 복사하여 직원들에게 공유해 주세요.')}
        </p>
        
        <div className="flex flex-col md:flex-row gap-4 md:items-center">
          <div className="flex-1">
            <label className="text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1 block">{t('회사명')}</label>
            <div className="text-lg font-medium text-neutral-900 dark:text-white">
              {appUser?.company_name || appUser?.company_code || t('소속 회사')}
            </div>
          </div>
          
          <div className="flex-2">
            <label className="text-xs font-bold text-neutral-500 dark:text-neutral-400 uppercase tracking-wider mb-1 block">{t('회사 식별 코드')}</label>
            {isLocalInstallMode() || (appUser?.planType as any) !== 'FREE' ? (
              <div className="flex items-center gap-2">
                <code className="px-4 py-2 bg-white dark:bg-black border border-neutral-300 dark:border-neutral-700 rounded-lg text-blue-600 dark:text-blue-400 font-mono font-bold text-lg tracking-wider">
                  {appUser?.company_code || "COBIL-COMPANY"}
                </code>
                <button 
                  onClick={handleCopyCode}
                  className="flex items-center gap-2 px-4 py-2 bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 rounded-lg transition-colors font-medium"
                >
                  {copied ? <Check className="w-4 h-4 text-green-500" /> : <Copy className="w-4 h-4" />}
                  {copied ? "복사됨!" : "복사"}
                </button>
              </div>
            ) : (
              <div className="relative overflow-hidden rounded-xl bg-gradient-to-r from-neutral-100 to-neutral-50 dark:from-neutral-800/50 dark:to-neutral-900/50 border border-neutral-200 dark:border-neutral-800 p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-blue-100 dark:bg-blue-900/30 rounded-lg text-blue-600 dark:text-blue-400">
                    <Lock className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="font-semibold text-neutral-900 dark:text-white text-sm">{t('직원 초대는 유료 플랜부터 가능합니다.')}</p>
                    <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{t('요금제를 업그레이드하고 회사 식별 코드를 잠금 해제하세요.')}</p>
                  </div>
                </div>
                <button
                  onClick={() => router.push('/billing')}
                  className="whitespace-nowrap flex items-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-lg transition-colors w-full sm:w-auto justify-center"
                >
                  {t('결제하고 잠금 해제')}<ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
