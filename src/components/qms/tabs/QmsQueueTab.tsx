"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Play, Plus, RefreshCw, AlertCircle } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { v2List } from "@/lib/v2/client";
import type { QualityInspectionRow } from "../useQmsData";

interface QmsQueueTabProps {
  onSelectInspection: (inspection: QualityInspectionRow) => void;
  onOpenCreatePendingModal?: () => void;
}

export function QmsQueueTab({ onSelectInspection, onOpenCreatePendingModal }: QmsQueueTabProps) {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [items, setItems] = useState<QualityInspectionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const companyId = appUser?.company_code || (appUser as any)?.companyId;
      const res = await v2List<QualityInspectionRow>(
        "quality-inspections",
        { filters: { status: 'PLANNED' }, limit: 200 },
        { companyId }
      );
      setItems(res.rows || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "대기 목록 로드 중 오류 발생");
    } finally {
      setLoading(false);
    }
  }, [appUser]);

  useEffect(() => {
    fetchQueue();
  }, [fetchQueue]);

  return (
    <div className="space-y-4">
      <div className="flex justify-between items-center">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold text-neutral-800 dark:text-neutral-100">
            {t("검사 대기 목록")} ({items.length})
          </h3>
          <button
            onClick={fetchQueue}
            disabled={loading}
            className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded text-neutral-500"
            title={t("새로고침")}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>
        {onOpenCreatePendingModal && (
          <button
            onClick={onOpenCreatePendingModal}
            className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            {t("검사 대기 직접 등록")}
          </button>
        )}
      </div>

      {error && (
        <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-lg text-xs text-rose-600 dark:text-rose-400 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {items.length === 0 && !loading && (
        <div className="bg-white dark:bg-neutral-800 p-8 text-center rounded-xl border border-neutral-200 dark:border-neutral-700">
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            {t("검사 대기가 없습니다. 입고 검수를 하면 자동으로 생기고, 직접 등록할 수도 있습니다.")}
          </p>
        </div>
      )}

      {items.length > 0 && (
        <div className="bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left text-neutral-600 dark:text-neutral-300">
              <thead className="bg-neutral-50 dark:bg-neutral-900/50 text-neutral-500 font-semibold border-b border-neutral-200 dark:border-neutral-700">
                <tr>
                  <th className="px-4 py-3">{t("문서 번호")}</th>
                  <th className="px-4 py-3">{t("출처 유형")}</th>
                  <th className="px-4 py-3">{t("출처 ID")}</th>
                  <th className="px-4 py-3">{t("품질 규격 ID")}</th>
                  <th className="px-4 py-3">{t("LOT ID")}</th>
                  <th className="px-4 py-3">{t("상태")}</th>
                  <th className="px-4 py-3">{t("등록일시")}</th>
                  <th className="px-4 py-3 text-right">{t("액션")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700">
                {items.map((item) => (
                  <tr key={item.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-700/50">
                    <td className="px-4 py-3 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                      {item.document_no}
                    </td>
                    <td className="px-4 py-3 font-semibold text-neutral-800 dark:text-neutral-200">
                      {item.source_type}
                    </td>
                    <td className="px-4 py-3 font-mono text-neutral-500">
                      {item.source_id}
                    </td>
                    <td className="px-4 py-3 font-mono text-neutral-500">
                      {item.quality_spec_id}
                    </td>
                    <td className="px-4 py-3 font-mono">
                      {item.lot_id || "-"}
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                        {item.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-neutral-400">
                      {item.created_at ? String(item.created_at).slice(0, 16).replace("T", " ") : "-"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => onSelectInspection(item)}
                        className="inline-flex items-center gap-1 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/80 text-indigo-600 dark:text-indigo-400 px-2.5 py-1.5 rounded-md font-semibold transition"
                      >
                        <Play className="w-3 h-3" />
                        {t("검사하기")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="p-3 text-xs text-neutral-500 bg-neutral-50 dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-700">
            {t("※ 품목명/코드 및 검사 LOT 수량은 자원 보강 준비 중입니다.")}
          </div>
        </div>
      )}
    </div>
  );
}
