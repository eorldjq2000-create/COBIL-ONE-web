"use client";

import { useLanguage } from "@/contexts/LanguageContext";
import { QualityClaim } from "@/hooks/useQualityClaims";
import { AlertOctagon, X, CheckCircle } from "lucide-react";
import ModalPortal from "@/components/common/ModalPortal";

interface ClaimDetailModalProps {
  selectedClaim: QualityClaim;
  onClose: () => void;
  onResolve: (claimId: string) => void;
}

export function ClaimDetailModal({
  selectedClaim,
  onClose,
  onResolve
}: ClaimDetailModalProps) {
  const { t } = useLanguage();

  return (
    <ModalPortal>
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 rounded-[32px] border border-white/20 shadow-2xl w-full max-w-md p-6 relative overflow-hidden transition-all scale-100">
        <button 
          onClick={onClose}
          className="absolute top-4 right-4 p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full"
        >
          <X className="w-5 h-5 text-slate-400" />
        </button>

        <div className="flex items-center space-x-3 mb-6">
          <AlertOctagon className="w-6 h-6 text-rose-500" />
          <div>
            <h3 className="text-lg font-bold text-slate-800 dark:text-white">{t('품질 하자 심사')}</h3>
            <span className="text-xs text-slate-400 font-mono">
              {selectedClaim.claim_no || `CLM-${selectedClaim.id.slice(0, 8).toUpperCase()}`}
            </span>
          </div>
        </div>

        <div className="space-y-4 text-sm mb-6">
          <div>
            <span className="text-xs text-slate-400 block">{t('하자 품목')}</span>
            <span className="font-semibold">{selectedClaim.item_name} ({selectedClaim.defect_qty}{t('개)')}</span>
          </div>
          <div>
            <span className="text-xs text-slate-400 block">{t('하자가 상세 사유')}</span>
            <span className="text-slate-600 dark:text-slate-300 block bg-slate-50 dark:bg-slate-800/40 p-3 rounded-xl mt-1 text-xs">
              {selectedClaim.reason || selectedClaim.defect_description}
            </span>
          </div>
        </div>

        {selectedClaim.status !== "RESOLVED" ? (
          <button
            onClick={() => {
              onResolve(selectedClaim.id);
              onClose();
            }}
            className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold flex items-center justify-center space-x-1.5 shadow-md shadow-indigo-600/10 transition-colors text-sm"
          >
            <CheckCircle className="w-4 h-4" />
            <span>{t('품질 클레임 종결 및 보상 반영')}</span>
          </button>
        ) : (
          <div className="text-center py-2.5 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold text-sm rounded-xl border border-emerald-100 dark:border-emerald-500/20">
            {t('본 클레임 건은 조치 종결(완료) 되었습니다.')}
          </div>
        )}
      </div>
    </div>
    </ModalPortal>
  );
}
