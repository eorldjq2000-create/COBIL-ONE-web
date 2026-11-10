"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Plus, RefreshCw, AlertCircle, FileText, Ban } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useConfirm } from "@/components/common/confirm/useConfirm";
import { toast } from "sonner";
import { v2List, v2Mutate } from "@/lib/v2/client";
import { toKstDateString } from "@/lib/kst";
import type { QmsSpec } from "@/lib/qms/qmsSpecTypes";

interface QmsSpecsTabProps {
  onOpenCreateSpec: (baseSpec?: QmsSpec) => void;
  onViewSpec?: (spec: QmsSpec) => void;
}

export function QmsSpecsTab({ onOpenCreateSpec, onViewSpec }: QmsSpecsTabProps) {
  const { t } = useLanguage();
  const confirm = useConfirm();
  const [specs, setSpecs] = useState<any[]>([]);
  const [itemsMap, setItemsMap] = useState<Map<string, string>>(new Map());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const fetchSpecs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [specRes, itemRes] = await Promise.all([
        v2List<any>("quality-specs", {}),
        v2List<any>("items", {}),
      ]);
      setSpecs(specRes.rows || []);
      const map = new Map<string, string>();
      for (const item of (itemRes.rows || [])) {
        if (item.id && item.name) map.set(item.id, item.name);
      }
      setItemsMap(map);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : t("기준서 로드 중 오류"));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    fetchSpecs();
  }, [fetchSpecs]);

  const filteredSpecs = specs.filter((s) => (showArchived ? true : s.status !== "CANCELLED"));

  const handleDeactivate = async (spec: any) => {
    if (!spec.id) return;
    if (!(await confirm({ message: t("해당 기준서를 사용 중지하시겠습니까? (되살리기는 새 버전을 등록해야 합니다)") }))) return;
    try {
      await v2Mutate(`/api/v2/r/quality-specs/${spec.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          valid_to: toKstDateString(),
          row_version: spec.row_version ?? 1,
        }),
      });
      toast.success(t("기준서 사용 중지 완료"));
      await fetchSpecs();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : t("비활성화 실패"));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-2">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-bold text-neutral-800 dark:text-neutral-100">
            {t("검사 기준서 관리")} ({filteredSpecs.length})
          </h3>
          <button
            onClick={fetchSpecs}
            disabled={loading}
            className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded text-neutral-500"
            title={t("새로고침")}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          </button>
          <label className="flex items-center gap-1.5 text-xs text-neutral-500 ml-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="rounded text-indigo-600 focus:ring-0"
            />
            <span>{t("보관(이전) 버전 포함")}</span>
          </label>
        </div>

        <button
          onClick={() => onOpenCreateSpec()}
          className="flex items-center justify-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg shadow-sm"
        >
          <Plus className="w-3.5 h-3.5" />
          {t("기준서 등록")}
        </button>
      </div>

      {error && (
        <div className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-lg text-xs text-rose-600 dark:text-rose-400 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {filteredSpecs.length === 0 && !loading && (
        <div className="bg-white dark:bg-neutral-800 p-8 text-center rounded-xl border border-neutral-200 dark:border-neutral-700">
          <p className="text-sm text-neutral-500 dark:text-neutral-400">
            {t("등록된 검사 기준서가 없습니다. 새 기준서를 등록해 보세요.")}
          </p>
        </div>
      )}

      {filteredSpecs.length > 0 && (
        <div className="overflow-x-auto bg-white dark:bg-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-700 shadow-sm">
          <table className="w-full text-xs text-left text-neutral-600 dark:text-neutral-300">
            <thead className="bg-neutral-50 dark:bg-neutral-900/50 text-neutral-500 font-semibold border-b border-neutral-200 dark:border-neutral-700">
              <tr>
                <th className="px-4 py-3">{t("품목 / SKU")}</th>
                <th className="px-4 py-3">{t("개정")}</th>
                <th className="px-4 py-3">{t("유효 시작일")}</th>
                <th className="px-4 py-3">{t("유효 종료일")}</th>
                <th className="px-4 py-3">{t("상태")}</th>
                <th className="px-4 py-3">{t("등록일자")}</th>
                <th className="px-4 py-3 text-right">{t("액션")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700">
              {filteredSpecs.map((spec) => (
                <tr key={spec.id || `${spec.item_id}_${spec.revision}`} className="hover:bg-neutral-50 dark:hover:bg-neutral-700/50">
                  <td className="px-4 py-3 font-semibold text-neutral-800 dark:text-neutral-200">
                    {itemsMap.get(spec.item_id) || spec.item_id}
                  </td>
                  <td className="px-4 py-3 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                    {spec.revision}
                  </td>
                  <td className="px-4 py-3">{spec.valid_from}</td>
                  <td className="px-4 py-3">{spec.valid_to || "-"}</td>
                  <td className="px-4 py-3">
                    <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                      {spec.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-neutral-400">
                    {spec.created_at ? spec.created_at.slice(0, 10) : "-"}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {onViewSpec && (
                        <button
                          onClick={() => onViewSpec(spec)}
                          className="p-1 hover:bg-neutral-100 dark:hover:bg-neutral-700 rounded text-neutral-500"
                          title={t("상세 보기")}
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        onClick={() => handleDeactivate(spec)}
                        className="p-1 hover:bg-rose-50 text-neutral-400 hover:text-rose-600 rounded"
                        title={t("사용 중지")}
                      >
                        <Ban className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
