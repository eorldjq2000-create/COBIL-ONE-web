"use client";

import React, { useState, useEffect, useCallback } from "react";
import { ShieldCheck, Save, Lock, Loader2, ChevronDown, ChevronUp } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { RankWeight } from "@/constants/rankWeight";
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";
import { RankPermissionMatrix as MatrixType } from "@/utils/permissions";
import { toast } from "sonner";

// 10개 직급 (rankWeight.ts 순서와 동일)
const RANKS = ["사원", "주임", "대리", "과장", "차장", "팀장", "부장", "지점장", "이사", "대표"] as const;

// 5개 모듈 (permissions.ts의 WRITE_PERMISSION_KEYS와 동일)
const MODULES = [
  { key: "canWriteFinance",    label: "재무/회계" },
  { key: "canWriteSales",      label: "영업/수주" },
  { key: "canWriteProduction", label: "생산/MES" },
  { key: "canManageWarehouse", label: "창고/재고" },
  { key: "canApproveOrders",   label: "결재 승인" },
] as const;

// 이 매트릭스를 편집할 수 있는 최소 RankWeight (이사=90 이상)
const MATRIX_EDIT_MIN_WEIGHT = 90;

export default function RankPermissionMatrix() {
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const apiFetch = useApiClient();

  const [matrix, setMatrix] = useState<MatrixType>({});
  const [isMigrated, setIsMigrated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(true);

  // 편집 권한: master 또는 rank >= 이사(90)
  const myWeight = RankWeight[appUser?.rank ?? "사원"] ?? 0;
  const canEdit = appUser?.role === "master" || myWeight >= MATRIX_EDIT_MIN_WEIGHT;

  const fetchMatrix = useCallback(async () => {
    if (!appUser?.company_code) return;
    setIsLoading(true);
    try {
      const res = await apiFetch("/api/settings/rank-permissions");
      if (!res.ok) throw new Error("fetch failed");
      const data = await res.json();
      setMatrix(data.matrix ?? {});
      setIsMigrated(data.migrated ?? false);
    } catch (err) {
      console.error("[RankPermissionMatrix] fetch error:", err);
      toast.error(t("권한 매트릭스를 불러오는 중 오류가 발생했습니다."));
    } finally {
      setIsLoading(false);
    }
  }, [appUser?.company_code]);

  useEffect(() => {
    fetchMatrix();
  }, [fetchMatrix]);

  const handleToggle = (rank: string, moduleKey: string) => {
    if (!canEdit) return;
    setMatrix(prev => {
      const current = (prev[rank as keyof MatrixType] as any)?.[moduleKey] ?? false;
      return {
        ...prev,
        [rank]: {
          ...((prev[rank as keyof MatrixType] as any) ?? {}),
          [moduleKey]: !current,
        },
      };
    });
  };

  const handleSave = async () => {
    if (!canEdit) return;
    setIsSaving(true);
    try {
      const res = await apiFetch("/api/settings/rank-permissions", {
        method: "PUT",
        body: JSON.stringify({ matrix }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "저장 실패");
      }
      setIsMigrated(true);
      toast.success(t("직급별 권한 매트릭스가 저장되었습니다."));
    } catch (err: any) {
      console.error("[RankPermissionMatrix] save error:", err);
      toast.error(err.message || t("저장 중 오류가 발생했습니다."));
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8 text-neutral-400 gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span className="text-sm">{t("권한 매트릭스 로딩 중...")}</span>
      </div>
    );
  }

  return (
    <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
      {/* 헤더 */}
      <div className="flex items-center justify-between px-5 py-4 bg-neutral-50 dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800">
        <div
          className="flex items-center gap-2 cursor-pointer select-none"
          onClick={() => setIsCollapsed(prev => !prev)}
        >
          <ShieldCheck className="w-4 h-4 text-indigo-500" />
          <span className="font-bold text-sm text-neutral-900 dark:text-white">
            {t("직급별 쓰기 권한 매트릭스")}
          </span>
          {!isMigrated && (
            <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 rounded-full border border-amber-200 dark:border-amber-800">
              {t("기존 설정 변환됨")}
            </span>
          )}
          {!canEdit && (
            <span className="flex items-center gap-1 px-2 py-0.5 text-[10px] font-bold bg-neutral-100 dark:bg-neutral-800 text-neutral-500 rounded-full border border-neutral-200 dark:border-neutral-700">
              <Lock className="w-2.5 h-2.5" />
              {t("읽기 전용")}
            </span>
          )}
          {isCollapsed ? (
            <ChevronDown className="w-4 h-4 text-neutral-400 ml-1" />
          ) : (
            <ChevronUp className="w-4 h-4 text-neutral-400 ml-1" />
          )}
        </div>
        <div className="flex items-center gap-2">
          {canEdit && !isCollapsed && (
            <button
              onClick={handleSave}
              disabled={isSaving}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg transition-colors shadow-sm"
            >
              {isSaving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              {isSaving ? t("저장 중...") : t("저장하기")}
            </button>
          )}
        </div>
      </div>

      {/* 그리드 & 푸터 (접힘 해제 시에만 노출) */}
      {!isCollapsed && (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[580px] text-xs">
              <thead>
                <tr className="bg-neutral-50 dark:bg-neutral-900/50">
                  <th className="text-left px-4 py-2.5 font-bold text-neutral-500 dark:text-neutral-400 w-20">
                    {t("직급")}
                  </th>
                  {MODULES.map(m => (
                    <th key={m.key} className="px-3 py-2.5 font-bold text-neutral-500 dark:text-neutral-400 text-center whitespace-nowrap">
                      {t(m.label)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {RANKS.map((rank, idx) => {
                  const rankRow = (matrix[rank] as any) ?? {};
                  return (
                    <tr
                      key={rank}
                      className={`border-t border-neutral-100 dark:border-neutral-800/50 ${idx % 2 === 0 ? "bg-white dark:bg-neutral-900" : "bg-neutral-50/50 dark:bg-neutral-900/30"}`}
                    >
                      <td className="px-4 py-2.5">
                        <span className="font-semibold text-neutral-800 dark:text-neutral-200">{t(rank)}</span>
                        <span className="ml-1.5 text-[10px] text-neutral-400 font-mono">{RankWeight[rank]}</span>
                      </td>
                      {MODULES.map(m => {
                        const checked = rankRow[m.key] === true;
                        return (
                          <td key={m.key} className="px-3 py-2.5 text-center">
                            <button
                              type="button"
                              disabled={!canEdit}
                              onClick={() => handleToggle(rank, m.key)}
                              className={`w-5 h-5 rounded border-2 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                                checked
                                  ? "bg-indigo-500 border-indigo-500 dark:bg-indigo-600 dark:border-indigo-600"
                                  : "bg-white dark:bg-neutral-800 border-neutral-300 dark:border-neutral-600"
                              } ${canEdit ? "cursor-pointer hover:scale-110" : "cursor-not-allowed opacity-60"}`}
                              aria-label={`${rank} ${m.label} ${checked ? "허용" : "차단"}`}
                              aria-checked={checked}
                              role="checkbox"
                            >
                              {checked && (
                                <svg className="w-full h-full p-0.5 text-white" viewBox="0 0 12 12" fill="none">
                                  <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* 푸터 안내 */}
          <div className="px-5 py-3 bg-neutral-50 dark:bg-neutral-900/50 border-t border-neutral-100 dark:border-neutral-800 text-[11px] text-neutral-400 leading-relaxed">
            * {t("개별 직원의 권한(직원 상세권한 탭)이 이 매트릭스보다 항상 우선 적용됩니다.")}
            {!canEdit && (
              <span className="block mt-0.5 text-amber-500 dark:text-amber-400">
                * {t("이 매트릭스는 이사/대표 이상 또는 master만 편집할 수 있습니다.")}
              </span>
            )}
          </div>
        </>
      )}
    </div>
  );
}
