"use client";

import React, { useState, useEffect, useCallback } from "react";
import { ShieldCheck, Save, Lock, Loader2, ChevronDown, ChevronUp } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { RankWeight } from "@/constants/rankWeight";
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";
import { RankPermissionMatrix as MatrixType } from "@/utils/permissions";
import { toast } from "sonner";

// 10개 직급 (rankWeight.ts 순서 및 가중치와 일치)
const RANKS = ["사원", "주임", "대리", "과장", "차장", "팀장", "부장", "지점장", "이사", "대표"] as const;

// 5개 모듈
const MODULES = [
  { key: "canWriteFinance",    label: "재무/회계 쓰기" },
  { key: "canWriteSales",      label: "영업/수주 쓰기" },
  { key: "canWriteProduction", label: "생산/MES 쓰기" },
  { key: "canManageWarehouse", label: "창고/재고 관리" },
  { key: "canApproveOrders",   label: "결재 승인" },
] as const;

const MATRIX_EDIT_MIN_WEIGHT = 90;

export default function RankPermissionMatrix() {
  const { appUser } = useAuth();
  const { t } = useLanguage();
  const apiFetch = useApiClient();

  const [thresholds, setThresholds] = useState<Record<string, string>>({
    canWriteFinance: "부장",
    canWriteSales: "과장",
    canWriteProduction: "대리",
    canManageWarehouse: "과장",
    canApproveOrders: "부장",
  });
  const [hasMismatch, setHasMismatch] = useState(false);
  const [isMigrated, setIsMigrated] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isCollapsed, setIsCollapsed] = useState(true);

  const myWeight = RankWeight[appUser?.rank ?? "사원"] ?? 0;
  const canEdit = appUser?.role === "master" || myWeight >= MATRIX_EDIT_MIN_WEIGHT;

  const fetchMatrix = useCallback(async () => {
    if (!appUser?.company_code) return;
    setIsLoading(true);
    try {
      const res = await apiFetch("/api/settings/rank-permissions");
      if (!res.ok) throw new Error("fetch failed");
      const data = await res.json();
      const currentMatrix: MatrixType = data.matrix ?? {};
      setIsMigrated(data.migrated ?? false);

      // 모듈별로 최소 허용 직급(threshold) 파싱
      const newThresholds: Record<string, string> = {};
      let mismatchFound = false;

      MODULES.forEach(m => {
        // 가장 낮은 weight의 허용 직급 찾기
        let lowestAllowedRank: string | null = null;
        let nonStandardPattern = false;

        RANKS.forEach(rank => {
          const isAllowed = (currentMatrix[rank] as any)?.[m.key] === true;
          if (isAllowed && !lowestAllowedRank) {
            lowestAllowedRank = rank;
          }
        });

        const selectedThreshold = lowestAllowedRank || "대표";
        newThresholds[m.key] = selectedThreshold;

        // 패턴이 "threshold 이상 모두 true, 미만 모두 false"와 일치하지 않는지 검사
        const thresholdWeight = RankWeight[selectedThreshold as keyof typeof RankWeight] || 100;
        RANKS.forEach(rank => {
          const w = RankWeight[rank];
          const isAllowed = (currentMatrix[rank] as any)?.[m.key] === true;
          const expected = w >= thresholdWeight;
          if (isAllowed !== expected) {
            nonStandardPattern = true;
          }
        });

        if (nonStandardPattern) {
          mismatchFound = true;
        }
      });

      setThresholds(newThresholds);
      setHasMismatch(mismatchFound);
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

  const handleSave = async () => {
    if (!canEdit) return;
    setIsSaving(true);
    try {
      // 5개 모듈 각각의 드롭다운 임계값을 바탕으로 기존 MatrixType 구조체(직급 × 모듈 boolean) 생성
      const computedMatrix: MatrixType = {};
      RANKS.forEach(rank => {
        const rWeight = RankWeight[rank];
        const rowPermissions: Record<string, boolean> = {};
        MODULES.forEach(m => {
          const thresholdRank = thresholds[m.key] || "대표";
          const tWeight = RankWeight[thresholdRank as keyof typeof RankWeight] || 100;
          rowPermissions[m.key] = rWeight >= tWeight;
        });
        computedMatrix[rank] = rowPermissions as any;
      });

      const res = await apiFetch("/api/settings/rank-permissions", {
        method: "PUT",
        body: JSON.stringify({ matrix: computedMatrix }),
      });
      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || "저장 실패");
      }
      setIsMigrated(true);
      setHasMismatch(false);
      toast.success(t("직급별 권한 기준이 저장되었습니다."));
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
            {t("모듈별 권한 허용 직급 기준")}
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

      {/* 접힘 해제 시 모듈별 드롭다운 렌더링 */}
      {!isCollapsed && (
        <div className="p-5 space-y-4 bg-white dark:bg-neutral-900">
          {hasMismatch && (
            <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-800 dark:text-amber-300">
              ⚠️ {t("기존 설정에 개별 직급 예외가 포함되어 있었습니다. 이 드롭다운을 저장하면 지정한 직급 이상 허용 기준으로 자동 통일됩니다.")}
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {MODULES.map(m => (
              <div key={m.key} className="p-4 bg-neutral-50 dark:bg-neutral-950 rounded-xl border border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
                <div>
                  <span className="font-bold text-sm text-neutral-800 dark:text-neutral-200 block">
                    {t(m.label)}
                  </span>
                  <span className="text-[11px] text-neutral-400">
                    선택한 직급 이상만 쓰기/승인 허용
                  </span>
                </div>
                <select
                  disabled={!canEdit}
                  value={thresholds[m.key] || "대표"}
                  onChange={(e) => setThresholds(prev => ({ ...prev, [m.key]: e.target.value }))}
                  className="bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-lg px-3 py-1.5 text-xs font-bold text-neutral-900 dark:text-white outline-none focus:ring-2 focus:ring-indigo-500 cursor-pointer disabled:opacity-60"
                >
                  {RANKS.map(rank => (
                    <option key={rank} value={rank}>
                      {rank} ({RankWeight[rank]}점) 이상
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          {/* 푸터 안내 */}
          <div className="pt-2 text-[11px] text-neutral-400 leading-relaxed border-t border-neutral-100 dark:border-neutral-800">
            * {t("개별 직원의 권한(직원 상세권한 탭)이 이 직급 기준보다 항상 우선 적용됩니다.")}
            {!canEdit && (
              <span className="block mt-0.5 text-amber-500 dark:text-amber-400">
                * {t("이 기준은 이사/대표 이상 또는 master만 편집할 수 있습니다.")}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
