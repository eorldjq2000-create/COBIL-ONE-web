"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Play, Plus, RefreshCw, AlertCircle } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { apiFetch } from "@/lib/apiClient";

interface QmsQueueTabProps {
  onSelectInspection: (inspection: Record<string, unknown>) => void;
  onOpenCreatePendingModal?: () => void;
}

export function QmsQueueTab({ onSelectInspection, onOpenCreatePendingModal }: QmsQueueTabProps) {
  const { t } = useLanguage();
  const [items, setItems] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch("/api/qms/inspections?status=PENDING_INSPECTION&limit=200");
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "대기 목록 로드 실패");
      }
      const data = await res.json();
      setItems(data.items || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "대기 목록 로드 중 오류 발생");
    } finally {
      setLoading(false);
    }
  }, []);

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
        <div className="overflow-x-auto bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm">
          <table className="w-full text-xs text-left text-neutral-600 dark:text-neutral-300">
            <thead className="bg-neutral-50 dark:bg-neutral-900/50 text-neutral-500 font-semibold border-b border-neutral-200 dark:border-neutral-700">
              <tr>
                <th className="px-4 py-3">{t("유형")}</th>
                <th className="px-4 py-3">{t("품목 / SKU")}</th>
                <th className="px-4 py-3">{t("LOT 번호")}</th>
                <th className="px-4 py-3">{t("수량")}</th>
                <th className="px-4 py-3">{t("출처")}</th>
                <th className="px-4 py-3">{t("등록일시")}</th>
                <th className="px-4 py-3 text-right">{t("액션")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700">
              {items.map((item) => {
                const itemData = (item.item as Record<string, unknown>) || {};
                const lotData = (item.lot as Record<string, unknown>) || {};
                const source = item.source_inbound_id
                  ? `${t("입고")} ${item.source_po_id || ""}`
                  : t("수동 등록");

                return (
                  <tr key={String(item.id)} className="hover:bg-neutral-50 dark:hover:bg-neutral-700/50">
                    <td className="px-4 py-3 font-semibold text-neutral-800 dark:text-neutral-200">
                      {String(item.inspection_type || "INCOMING")}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-neutral-800 dark:text-neutral-200">
                        {String(itemData.item_name || item.item_code || "-")}
                      </div>
                      <div className="text-[11px] text-neutral-400">
                        {String(itemData.sku_code || itemData.item_id || "-")}
                      </div>
                    </td>
                    <td className="px-4 py-3 font-mono">
                      {String(lotData.lot_number || item.lot_id || "-")}
                    </td>
                    <td className="px-4 py-3 font-bold text-neutral-700 dark:text-neutral-200">
                      {Number(item.lot_size || 0)}
                    </td>
                    <td className="px-4 py-3 text-neutral-500">{source}</td>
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
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
