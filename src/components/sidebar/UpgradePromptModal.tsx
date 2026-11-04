"use client"

import React from 'react'
import { Lock, ChevronRight, X, Send } from 'lucide-react'
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from "@/components/common/ModalPortal";
import { useAuth } from "@/contexts/AuthContext";
import { isBillingAdmin } from "@/components/billing/billingAccessGuard";
import { toast } from "sonner";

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
  const { appUser } = useAuth();
  const canManageBilling = isBillingAdmin(appUser);

  if (!upgradeFeature) return null

  const isScm = upgradeFeature.toLowerCase().includes('scm') || upgradeFeature.includes('물류');

  const handleRequestToAdmin = () => {
    toast.success(
      t('대표자(관리자) 계정에서 모듈을 추가 결제한 후 이용해 주세요.')
    );
    onClose();
  };

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white dark:bg-neutral-900 w-full max-w-md rounded-2xl p-6 shadow-xl animate-in zoom-in-95 duration-200 border border-neutral-200 dark:border-neutral-800">
        <div className="flex justify-between items-start mb-4">
          <div className="p-3 bg-blue-50 dark:bg-blue-900/30 rounded-xl text-blue-600 dark:text-blue-400">
            <Lock className="w-6 h-6" />
          </div>
          <button 
            onClick={onClose}
            className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors text-neutral-500"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <h3 className="text-xl font-bold text-neutral-900 dark:text-white mb-2">
          {t('모듈 구독 및 연계 기능 제한')}
        </h3>
        <p className="text-sm text-neutral-600 dark:text-neutral-300 mb-6 leading-relaxed">
          {isScm ? (
            t('스마트 SCM & 물류 모듈을 구독하시면 수주/발주와 실시간 연계하여 자동 출하, 창고 재고 차감 및 B2B 숏츠 뷰어를 무제한 연계하여 이용하실 수 있습니다.')
          ) : (
            <>{t('선택하신')} <strong className="text-blue-600 dark:text-blue-400">[{t(upgradeFeature)}]</strong> {t('모듈은 해당 구독 요금제에서 지원됩니다. 요금제를 활성화하고 기능을 연계하여 사용하세요.')}</>
          )}
        </p>

        <div className="flex flex-col gap-2">
          {canManageBilling ? (
            <button 
              onClick={() => {
                router.push('/settings/billing')
                onClose()
              }}
              className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl transition-colors flex items-center justify-center gap-1.5 shadow-md shadow-blue-500/10"
            >
              {t('구독 요금제 보러가기')}<ChevronRight className="w-4.5 h-4.5" />
            </button>
          ) : (
            <button 
              onClick={handleRequestToAdmin}
              className="w-full py-3 bg-slate-800 hover:bg-slate-900 dark:bg-slate-700 dark:hover:bg-slate-600 text-white font-bold rounded-xl transition-colors flex items-center justify-center gap-2 shadow-md"
            >
              <Send className="w-4 h-4" />
              {t('대표이사(관리자)에게 기능 요청하기')}
            </button>
          )}
          <button 
            onClick={onClose}
            className="w-full py-2.5 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-600 dark:text-neutral-300 font-medium rounded-xl transition-colors text-sm"
          >
            {t('닫기')}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  )
}
