"use client"

import React from 'react'
import { Lock, ChevronRight, X } from 'lucide-react'
import { useLanguage } from "@/contexts/LanguageContext";

interface UpgradePromptModalProps {
  upgradeFeature: string | null
  onClose: () => void
  router: any
}

export default function UpgradePromptModal({
  upgradeFeature,
  onClose,
  router
}: UpgradePromptModalProps) {
    const { t } = useLanguage();
  if (!upgradeFeature) return null

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white dark:bg-neutral-900 w-full max-w-sm rounded-2xl p-6 shadow-xl animate-in zoom-in-95 duration-200 border border-neutral-200 dark:border-neutral-850">
        <div className="flex justify-between items-start mb-4">
          <div className="p-2 bg-blue-50 dark:bg-blue-900/30 rounded-xl text-blue-600 dark:text-blue-400">
            <Lock className="w-6 h-6" />
          </div>
          <button 
            onClick={onClose}
            className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors text-neutral-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <h3 className="text-lg font-bold text-neutral-900 dark:text-white mb-2">{t('기능 사용 제한')}</h3>
        <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-6 leading-relaxed">
          {t('선택하신')}<strong className="text-neutral-800 dark:text-neutral-200">[{upgradeFeature}]</strong> {t('기능은 상위 요금제에서만 무제한 지원됩니다. 요금제를 업그레이드하고 기능을 바로 시작하세요.')}</p>

        <div className="flex flex-col gap-2">
          <button 
            onClick={() => {
              router.push('/billing')
              onClose()
            }}
            className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5 shadow-md shadow-blue-500/10"
          >
            {t('요금제 보러가기')}<ChevronRight className="w-4.5 h-4.5" />
          </button>
          <button 
            onClick={onClose}
            className="w-full py-3 bg-neutral-100 hover:bg-neutral-205 dark:bg-neutral-800 dark:hover:bg-neutral-750 text-neutral-700 dark:text-neutral-300 font-bold rounded-xl transition-colors text-sm"
          >
            {t('닫기')}</button>
        </div>
      </div>
    </div>
  )
}
