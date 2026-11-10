"use client";

import React, { useState } from "react";
import { toast } from "sonner";
import { useLanguage } from "@/contexts/LanguageContext";
import { v2Mutate } from "@/lib/v2/client";
import type { NonconformanceRow } from "../useQmsData";

interface QmsNcrsTabProps {
  ncrs: NonconformanceRow[];
  onDisposition?: (ncrId: string, action: string) => void;
  onRefresh?: () => void;
}

export function QmsNcrsTab({ ncrs, onRefresh }: QmsNcrsTabProps) {
  const { t } = useLanguage();
  const [escalatingId, setEscalatingId] = useState<string | null>(null);
  const [actionPlans, setActionPlans] = useState<Record<string, string>>({});

  const handleEscalate = async (ncr: NonconformanceRow) => {
    const plan = (actionPlans[ncr.id] || "").trim();
    if (!plan || escalatingId) return;
    setEscalatingId(ncr.id);
    try {
      const capa = await v2Mutate<{ document_no?: string; id?: string }>('/api/v2/r/capas', {
        method: 'POST',
        body: JSON.stringify({
          nonconformance_id: ncr.id,
          root_cause: ncr.description,
          action_plan: plan,
        }),
      });
      if (!capa.id) throw new Error(t("CAPA 생성 응답에 ID가 없습니다."));
      try {
        if (ncr.status === 'OPEN') {
          await v2Mutate(`/api/v2/r/nonconformances/${encodeURIComponent(ncr.id)}/transition`, {
            method: 'POST',
            body: JSON.stringify({ from: 'OPEN', to: 'INVESTIGATING' }),
          });
          await v2Mutate(`/api/v2/r/nonconformances/${encodeURIComponent(ncr.id)}/transition`, {
            method: 'POST',
            body: JSON.stringify({ from: 'INVESTIGATING', to: 'CAPA' }),
          });
        } else {
          await v2Mutate(`/api/v2/r/nonconformances/${encodeURIComponent(ncr.id)}/transition`, {
            method: 'POST',
            body: JSON.stringify({ from: ncr.status, to: 'CAPA' }),
          });
        }
      } catch (transitionError) {
        try {
          await v2Mutate(`/api/v2/r/capas/${encodeURIComponent(capa.id)}/cancel`, {
            method: 'POST',
            body: JSON.stringify({ reason: 'NCR escalation failed' }),
          });
        } catch {
          throw new Error(`${t("CAPA 취소에 실패했습니다. 생성된 문서를 확인하세요.")} ${capa.document_no || capa.id}`);
        }
        throw transitionError;
      }

      const capaNo = capa?.document_no || capa?.id || "";
      toast.success(capaNo ? `${capaNo}: ${t("CAPA 승격 완료")}` : t("CAPA 승격 완료"));
      if (onRefresh) {
        onRefresh();
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : t("CAPA 승격 중 오류가 발생했습니다.");
      toast.error(msg);
    } finally {
      setEscalatingId(null);
    }
  };

  return (
    <div className="bg-white dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-xl overflow-hidden shadow-sm space-y-0">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
            <tr>
              <th className="p-3">{t("문서 번호")}</th>
              <th className="p-3">{t("결함 내용")}</th>
              <th className="p-3">{t("검사 ID")}</th>
              <th className="p-3">{t("LOT ID")}</th>
              <th className="p-3">{t("진행 상태")}</th>
              <th className="p-3">{t("등록일")}</th>
              <th className="p-3">{t("시정 조치 계획")}</th>
              <th className="p-3 text-right">{t("액션")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
            {ncrs.length === 0 ? (
              <tr>
                <td colSpan={8} className="p-8 text-center text-neutral-400">
                  {t("발행된 부적합 보고서(NCR)가 없습니다.")}
                </td>
              </tr>
            ) : (
              ncrs.map((n) => (
                <tr key={n.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-700/40 transition">
                  <td className="p-3 font-mono font-bold text-amber-600 dark:text-amber-400">
                    {n.document_no}
                  </td>
                  <td className="p-3 font-semibold text-neutral-800 dark:text-neutral-200">
                    {n.description}
                  </td>
                  <td className="p-3 font-mono text-neutral-500">
                    {n.inspection_id || "-"}
                  </td>
                  <td className="p-3 font-mono text-neutral-500">
                    {n.lot_id || "-"}
                  </td>
                  <td className="p-3">
                    <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                      {n.status}
                    </span>
                  </td>
                  <td className="p-3 text-neutral-500">
                    {n.created_at ? n.created_at.slice(0, 10) : "-"}
                  </td>
                  <td className="p-3">
                    <input
                      type="text"
                      placeholder={t("시정 조치 계획 입력 (필수)")}
                      value={actionPlans[n.id] || ""}
                      onChange={(e) => setActionPlans((prev) => ({ ...prev, [n.id]: e.target.value }))}
                      className="w-full min-w-[140px] px-2 py-1 text-xs border border-neutral-300 dark:border-neutral-700 rounded bg-white dark:bg-neutral-900"
                    />
                  </td>
                  <td className="p-3 text-right">
                    <button
                      disabled={escalatingId === n.id || !(actionPlans[n.id] || "").trim()}
                      onClick={() => handleEscalate(n)}
                      className="px-2 py-1 bg-amber-50 hover:bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300 rounded text-[10px] font-bold transition disabled:opacity-50"
                    >
                      {escalatingId === n.id ? t("승격 중...") : t("CAPA 승격")}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <div className="p-3 text-xs text-neutral-500 bg-neutral-50 dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-700">
        {t("※ 영향 수량(affected_qty) 및 처분 상세(disposition)는 자원 보강 준비 중입니다.")}
      </div>
    </div>
  );
}
