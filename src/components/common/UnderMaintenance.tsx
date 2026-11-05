"use client"

import React from 'react'
import { HardHat, AlertTriangle, ArrowLeft } from 'lucide-react'
import { useLocalizedRouter } from '@/hooks/useLocalizedRouter'
import { useLanguage } from '@/contexts/LanguageContext'

export default function UnderMaintenance() {
  const router = useLocalizedRouter()
  const { t } = useLanguage()

  return (
    <div className="flex-1 min-h-[calc(100vh-4rem)] flex items-center justify-center p-6 bg-neutral-50 dark:bg-neutral-950">
      <div className="max-w-md w-full bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-3xl p-10 text-center shadow-sm space-y-6 animate-in fade-in zoom-in duration-500">
        
        <div className="relative w-24 h-24 mx-auto mb-2">
          <div className="absolute inset-0 bg-amber-100 dark:bg-amber-900/30 rounded-full animate-pulse"></div>
          <div className="absolute inset-2 bg-amber-200 dark:bg-amber-800/40 rounded-full"></div>
          <div className="absolute inset-0 flex items-center justify-center">
            <HardHat className="w-10 h-10 text-amber-600 dark:text-amber-500" strokeWidth={1.5} />
          </div>
        </div>
        
        <div className="space-y-3">
          <h2 className="text-2xl font-bold text-neutral-900 dark:text-white tracking-tight">
            {t('시스템 점검 중입니다')}
          </h2>
          <p className="text-sm text-neutral-500 dark:text-neutral-400 leading-relaxed break-keep">
            {t('현재 관리자에 의해 해당 기능 및 메뉴의 접근이 임시 차단(비활성화) 되었습니다. 시스템 설정 변경 또는 업데이트가 진행 중일 수 있습니다.')}
          </p>
        </div>

        <div className="bg-neutral-50 dark:bg-neutral-950 rounded-2xl p-4 border border-neutral-100 dark:border-neutral-800 flex items-start gap-3 text-left">
          <AlertTriangle className="w-5 h-5 text-neutral-400 shrink-0 mt-0.5" />
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            {t('데이터는 안전하게 보존 중이며, 점검이 완료되어 기능이 재활성화되면 정상적으로 다시 이용하실 수 있습니다.')}
          </p>
        </div>

        <button 
          onClick={() => router.push('/dashboard')}
          className="w-full mt-2 bg-neutral-900 hover:bg-neutral-800 dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-black font-bold py-3.5 rounded-xl transition-all flex items-center justify-center gap-2 shadow-sm hover:shadow-md"
        >
          <ArrowLeft className="w-4 h-4" />
          {t('대시보드로 돌아가기')}
        </button>
      </div>
    </div>
  )
}
