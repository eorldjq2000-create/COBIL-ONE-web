"use client";

import React, { useState } from "react";
import { Plus, RefreshCw, AlertCircle, FileText, Ban } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useQmsSpecs } from "@/hooks/qms/useQmsSpecs";
import type { QmsSpec } from "@/lib/qms/qmsSpecTypes";
import { useConfirm } from "@/components/common/confirm/useConfirm";
import { toast } from "sonner";

interface QmsSpecsTabProps {
  onOpenCreateSpec: (baseSpec?: QmsSpec) => void;
  onViewSpec?: (spec: QmsSpec) => void;
}

export function QmsSpecsTab({ onOpenCreateSpec, onViewSpec }: QmsSpecsTabProps) {
  const { t } = useLanguage();
  const confirm = useConfirm();
  const { specs, loading, error, reload, deactivateSpec } = useQmsSpecs();
  const [showArchived, setShowArchived] = useState(false);

  const filteredSpecs = specs.filter((s) => (showArchived ? true : s.active));

  const handleDeactivate = async (spec: QmsSpec) => {
    if (!spec.id) return;
    if (!(await confirm({ message: t("해당 기준서를 사용 중지하시겠습니까? (되살리기는 새 버전을 등록해야 합니다)") }))) return;
    try {
      await deactivateSpec(spec.id);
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
            onClick={reload}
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
                <th className="px-4 py-3">{t("검사 유형")}</th>
                <th className="px-4 py-3">{t("버전")}</th>
                <th className="px-4 py-3">{t("항목 수")}</th>
                <th className="px-4 py-3">{t("AQL")}</th>
                <th className="px-4 py-3">{t("상태")}</th>
                <th className="px-4 py-3">{t("등록일자")}</th>
                <th className="px-4 py-3 text-right">{t("액션")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-700">
              {filteredSpecs.map((spec) => (
                <tr key={spec.id || `${spec.item_key}_${spec.version}`} className="hover:bg-neutral-50 dark:hover:bg-neutral-700/50">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-neutral-800 dark:text-neutral-200">{spec.item_name}</div>
                    <div className="text-[11px] text-neutral-400 font-mono">{spec.item_key}</div>
                  </td>
                  <td className="px-4 py-3 font-semibold">{spec.inspection_type}</td>
                  <td className="px-4 py-3 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                    v{spec.version}
                  </td>
                  <td className="px-4 py-3">{spec.items?.length || 0}{t("개")}</td>
                  <td className="px-4 py-3 font-mono">{spec.aql_level} · {spec.aql_value}%</td>
                  <td className="px-4 py-3">
                    {spec.active ? (
                      <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400">
                        {t("사용 중")}
                      </span>
                    ) : (
                      <span className="px-2 py-0.5 rounded text-[11px] font-semibold bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400">
                        {t("보관")}
                      </span>
                    )}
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
                      {spec.active && (
                        <>
                          <button
                            onClick={() => onOpenCreateSpec(spec)}
                            className="bg-indigo-50 hover:bg-indigo-100 text-indigo-600 px-2 py-1 rounded text-[11px] font-semibold"
                          >
                            {t("새 버전")}
                          </button>
                          <button
                            onClick={() => handleDeactivate(spec)}
                            className="p-1 hover:bg-rose-50 text-neutral-400 hover:text-rose-600 rounded"
                            title={t("사용 중지")}
                          >
                            <Ban className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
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
