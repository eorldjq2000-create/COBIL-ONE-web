"use client"

import React from "react"
import Link from "next/link"
import { Lock, CreditCard } from "lucide-react"
import { useLanguage } from "@/contexts/LanguageContext"
import ModalPortal from '@/components/common/ModalPortal';
import { isLocalInstallMode } from "@/lib/local/localMode";

interface PlanUpgradeModalProps {
  isOpen: boolean
  onClose: () => void
}

export function PlanUpgradeModal({ isOpen, onClose }: PlanUpgradeModalProps) {
  const { t } = useLanguage()

  if (isLocalInstallMode() || !isOpen) return null

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-2xl overflow-hidden shadow-2xl animate-in zoom-in-95 duration-200 border border-neutral-200 dark:border-neutral-800 relative">
        <div className="bg-gradient-to-br from-blue-600 to-indigo-700 p-8 text-center relative overflow-hidden">
          <div className="absolute inset-0 opacity-20 bg-[radial-gradient(circle,rgba(255,255,255,0.35)_1px,transparent_1px)] bg-[length:12px_12px] mix-blend-overlay"></div>
          <Lock className="w-12 h-12 text-blue-200 mx-auto mb-4" />
          <h3 className="text-xl font-extrabold text-white mb-2 relative z-10">
            {t("지점 캘린더 기능")}
          </h3>
          <p className="text-blue-100 text-sm relative z-10">
            {t("이 기능은 상위 요금제 전용 프리미엄 기능입니다.")}
          </p>
        </div>

        <div className="p-6 text-center">
          <p className="text-neutral-600 dark:text-neutral-400 mb-6 leading-relaxed text-sm">
            {t("코빌원(COBIL-ONE)을 업그레이드하고")}
            <br />
            {t("제한 없이 모든 강력한 기능들을 마음껏 사용해 보세요!")}
          </p>

          <div className="flex flex-col gap-3">
            <Link
              href="/billing"
              onClick={onClose}
              className="w-full py-3 px-4 bg-blue-600 text-white rounded-xl font-bold hover:bg-blue-700 transition-colors shadow-lg shadow-blue-600/30 flex items-center justify-center gap-2"
            >
              <CreditCard className="w-5 h-5" />
              {t("요금제 업그레이드 하기")}
            </Link>
            <button
              onClick={onClose}
              className="w-full py-3 px-4 text-neutral-500 font-medium hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-xl transition-colors"
            >
              {t("나중에 하기")}
            </button>
          </div>
        </div>
      </div>
    </div>
    </ModalPortal>
  )
}
