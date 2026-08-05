 "use client";

import { useState, useEffect } from "react";
import { useQualityClaims, QualityClaim } from "@/hooks/useQualityClaims";
import { collection, getDocs } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";
import { AlertOctagon, X, Plus, ClipboardList, CheckCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/contexts/LanguageContext";

export default function CustomerQualityClaimsPage() {
    const { t } = useLanguage();
  const router = useRouter();
  const { appUser } = useAuth();
  const { claims, loading, handleSubmitClaim, handleResolveClaim } = useQualityClaims();

  // 모달 상태
  const [selectedClaim, setSelectedClaim] = useState<QualityClaim | null>(null);
  const [isNewModalOpen, setIsNewModalOpen] = useState(false);

  // 신규 입력 상태 및 멱등성 락
  const [orderNo, setOrderNo] = useState("");
  const [itemName, setItemName] = useState("");
  const [defectQty, setDefectQty] = useState(1);
  const [reason, setReason] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleCreate = async () => {
    if (isSubmitting) return;

    // 빈 폼 제출 방어 유효성 검사 (Form Validation)
    if (!orderNo.trim()) {
      alert(t("발주서 번호를 입력해주세요."));
      return;
    }
    if (!itemName.trim()) {
      alert(t("불량 자재명을 입력해주세요."));
      return;
    }
    if (defectQty <= 0) {
      alert(t("결함 수량은 1개 이상이어야 합니다."));
      return;
    }
    if (!reason.trim()) {
      alert(t("구체적인 불량 사유를 입력해주세요."));
      return;
    }

    setIsSubmitting(true);
    try {
      const ok = await handleSubmitClaim({
        order_number: orderNo.trim(),
        item_name: itemName.trim(),
        defect_qty: defectQty,
        reason: reason.trim()
      });
      if (ok) {
        setIsNewModalOpen(false);
        setOrderNo("");
        setItemName("");
        setDefectQty(1);
        setReason("");
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-6 text-slate-800 dark:text-white">
      <div className="flex justify-between items-center">
        <h2 className="text-2xl font-bold">{t('품질 및 자재 클레임 관리')}</h2>
        <button
          onClick={() => setIsNewModalOpen(true)}
          className="flex items-center space-x-1.5 px-5 py-3 bg-rose-600 hover:bg-rose-700 text-white rounded-xl font-bold shadow-md shadow-rose-600/10 transition-colors"
        >
          <Plus className="w-5 h-5" />
          <span>{t('신규 클레임 접수')}</span>
        </button>
      </div>

      {loading ? (
        <div className="text-center py-12 text-slate-400">{t('품질 대장을 로드하는 중입니다...')}</div>
      ) : (
        <div className="bg-white dark:bg-slate-900 rounded-[24px] border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
          <table className="w-full text-left text-sm text-slate-600 dark:text-slate-300">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800 text-slate-400 dark:text-slate-500 font-semibold">
                <th className="px-6 py-4">{t('접수 전표 ID')}</th>
                <th className="px-6 py-4">{t('연계 발주서')}</th>
                <th className="px-6 py-4">{t('품목명')}</th>
                <th className="px-6 py-4">{t('결함 수량')}</th>
                <th className="px-6 py-4">{t('현재 상태')}</th>
              </tr>
            </thead>
            <tbody>
              {claims.map((claim) => (
                <tr 
                  key={claim.id} 
                  onClick={() => setSelectedClaim(claim)}
                  className="border-b border-slate-50 dark:border-slate-800 hover:bg-slate-50/50 dark:hover:bg-slate-800/30 cursor-pointer transition-colors"
                >
                  <td className="px-6 py-4 font-mono font-semibold text-slate-800 dark:text-slate-100">
                    CLM-{claim.id.slice(0, 8).toUpperCase()}
                  </td>
                  <td className="px-6 py-4 font-mono">{claim.order_number}</td>
                  <td className="px-6 py-4 font-semibold">{claim.item_name}</td>
                  <td className="px-6 py-4 text-rose-500 font-bold">{claim.defect_qty}{t('개')}</td>
                  <td className="px-6 py-4">
                    <span className={`px-2.5 py-1 text-xs font-semibold rounded-full border ${
                      claim.status === "RESOLVED"
                        ? "bg-emerald-50 text-emerald-600 border-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/20"
                        : "bg-rose-50 text-rose-600 border-rose-100 dark:bg-rose-500/10 dark:text-rose-400 dark:border-rose-500/20"
                    }`}>
                      {claim.status === "RESOLVED" ? "해결 완료" : "심사 대기중"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {claims.length === 0 && (
            <div className="text-center py-20 text-slate-400">
              {t('품질 하자 클레임 상신 이력이 존재하지 않습니다.')}</div>
          )}
        </div>
      )}

      {/* 클레임 상세 및 판정 완료 모달 */}
      {selectedClaim && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-[32px] border border-white/20 shadow-2xl w-full max-w-md p-6 relative overflow-hidden transition-all scale-100">
            <button 
              onClick={() => setSelectedClaim(null)}
              className="absolute top-4 right-4 p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full"
            >
              <X className="w-5 h-5 text-slate-400" />
            </button>

            <div className="flex items-center space-x-3 mb-6">
              <AlertOctagon className="w-6 h-6 text-rose-500" />
              <div>
                <h3 className="text-lg font-bold text-slate-800 dark:text-white">{t('품질 하자 심사')}</h3>
                <span className="text-xs text-slate-400 font-mono">CLM-{selectedClaim.id.slice(0, 8).toUpperCase()}</span>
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
                  {selectedClaim.reason}
                </span>
              </div>
            </div>

            {selectedClaim.status !== "RESOLVED" ? (
              <button
                onClick={() => {
                  handleResolveClaim(selectedClaim.id);
                  setSelectedClaim(null);
                }}
                className="w-full py-3 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold flex items-center justify-center space-x-1.5 shadow-md shadow-indigo-600/10 transition-colors text-sm"
              >
                <CheckCircle className="w-4 h-4" />
                <span>{t('품질 클레임 종결 및 보상 반영')}</span>
              </button>
            ) : (
              <div className="text-center py-2.5 bg-emerald-50 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-semibold text-sm rounded-xl border border-emerald-100 dark:border-emerald-500/20">
                {t('본 클레임 건은 조치 종결(완료) 되었습니다.')}</div>
            )}
          </div>
        </div>
      )}

      {/* 신규 클레임 등록 모달 */}
      {isNewModalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-[32px] border border-white/20 shadow-2xl w-full max-w-md p-6 relative overflow-hidden transition-all scale-100">
            <button 
              onClick={() => setIsNewModalOpen(false)}
              className="absolute top-4 right-4 p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full"
            >
              <X className="w-5 h-5 text-slate-400" />
            </button>

            <div className="flex items-center space-x-3 mb-6">
              <ClipboardList className="w-6 h-6 text-rose-500" />
              <h3 className="text-lg font-bold">{t('결함 자재 클레임 상신')}</h3>
            </div>

            <div className="space-y-4 mb-6">
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5">{t('발주서 번호')}</label>
                <input
                  type="text"
                  value={orderNo}
                  onChange={(e) => setOrderNo(e.target.value)}
                  placeholder={t('예: PO-2026-001')}
                  className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5">{t('불량 자재명')}</label>
                <input
                  type="text"
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  placeholder={t('예: 실리콘 마감링')}
                  className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5">{t('결함 수량')}</label>
                <input
                  type="number"
                  min={1}
                  value={defectQty}
                  onChange={(e) => setDefectQty(Number(e.target.value))}
                  className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1.5">{t('구체적인 불량 사유')}</label>
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={t('자재 크랙 결함 발생...')}
                  rows={3}
                  className="w-full border border-slate-200 dark:border-slate-700 dark:bg-slate-800 rounded-xl px-3 py-2 text-sm"
                />
              </div>
            </div>

            <button
              onClick={handleCreate}
              disabled={isSubmitting}
              className="w-full py-3 bg-rose-600 hover:bg-rose-700 disabled:bg-slate-400 text-white rounded-xl font-bold flex items-center justify-center space-x-1.5 shadow-md shadow-rose-600/10 transition-colors text-sm disabled:cursor-not-allowed"
            >
              <span>{isSubmitting ? t('클레임 제출 중...') : t('클레임 제출')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
