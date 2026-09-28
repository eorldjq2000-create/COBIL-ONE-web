import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { RankWeight } from "@/constants/rankWeight";
import { MODULES, RANKS } from "./hooks/useRankPermissionMatrix";

interface RankPermissionDropdownGridProps {
  thresholds: Record<string, string>;
  setThresholds: React.Dispatch<React.SetStateAction<Record<string, string>>>;
  canEdit: boolean;
  hasMismatch: boolean;
}

export default function RankPermissionDropdownGrid({
  thresholds,
  setThresholds,
  canEdit,
  hasMismatch,
}: RankPermissionDropdownGridProps) {
  const { t } = useLanguage();

  return (
    <div className="p-5 space-y-4 bg-white dark:bg-neutral-900">
      {hasMismatch && (
        <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-800 dark:text-amber-300">
          ⚠️ {t("기존 설정에 개별 직급 예외가 포함되어 있었습니다. 이 드롭다운을 저장하면 지정한 직급 이상 허용 기준으로 자동 통일됩니다.")}
        </div>
      )}

      {/* 쓰기·승인 권한 */}
      <div className="space-y-2">
        <h4 className="text-xs font-bold text-neutral-700 dark:text-neutral-300">
          {t("쓰기·승인 권한")}
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {MODULES.filter(m => m.kind === "write").map(m => (
            <div key={m.key} className="p-4 bg-neutral-50 dark:bg-neutral-950 rounded-xl border border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
              <div>
                <span className="font-bold text-sm text-neutral-800 dark:text-neutral-200 block">
                  {t(m.label)}
                </span>
                <span className="text-[11px] text-neutral-400">
                  {t("선택한 직급 이상만 쓰기/승인 허용")}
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
      </div>

      {/* 보기 권한 */}
      <div className="space-y-2 pt-2">
        <h4 className="text-xs font-bold text-neutral-700 dark:text-neutral-300">
          {t("보기 권한")}
        </h4>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {MODULES.filter(m => m.kind === "view").map(m => (
            <div key={m.key} className="p-4 bg-neutral-50 dark:bg-neutral-950 rounded-xl border border-neutral-200 dark:border-neutral-800 flex items-center justify-between">
              <div>
                <span className="font-bold text-sm text-neutral-800 dark:text-neutral-200 block">
                  {t(m.label)}
                </span>
                <span className="text-[11px] text-neutral-400">
                  {t("선택한 직급 이상만 보기 허용")}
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
  );
}
