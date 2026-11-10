"use client";

import { useLanguage } from "@/contexts/LanguageContext";
import { QualityClaim } from "@/hooks/useQualityClaims";

interface QualityClaimsTableProps {
  claims: QualityClaim[];
  loading: boolean;
  onSelectClaim: (claim: QualityClaim) => void;
}

export function QualityClaimsTable({
  claims,
  loading,
  onSelectClaim
}: QualityClaimsTableProps) {
  const { t } = useLanguage();

  if (loading) {
    return (
      <div className="text-center py-12 text-slate-400">
        {t('품질 대장을 로드하는 중입니다...')}
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-slate-900 rounded-[24px] border border-slate-100 dark:border-slate-800 shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[650px] text-left text-sm text-slate-600 dark:text-slate-300">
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
                onClick={() => onSelectClaim(claim)}
                className="border-b border-slate-50 dark:border-slate-800 hover:bg-slate-50/50 dark:hover:bg-slate-800/30 cursor-pointer transition-colors"
              >
                <td className="px-6 py-4 font-mono font-semibold text-slate-800 dark:text-slate-100">
                  {claim.claim_no || `CLM-${claim.id.slice(0, 8).toUpperCase()}`}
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
                    {claim.status === "RESOLVED" ? t("해결 완료") : t("심사 대기중")}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {claims.length === 0 && (
        <div className="text-center py-20 text-slate-400">
          {t('품질 하자 클레임 상신 이력이 존재하지 않습니다.')}
        </div>
      )}
    </div>
  );
}
