"use client";

import React from "react";
import { X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface POApprovalLineSectionProps {
  availableStaff: any[];
  selectedApproverIds: string[];
  branch?: string;
  onSelectApprover: (uid: string) => void;
  onRemoveApprover: (uid: string) => void;
}

export function POApprovalLineSection({
  availableStaff,
  selectedApproverIds,
  branch,
  onSelectApprover,
  onRemoveApprover,
}: POApprovalLineSectionProps) {
  const { t } = useLanguage();

  return (
    <div className="border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 bg-neutral-50 dark:bg-neutral-800/20">
      <label className="block text-xs font-semibold text-neutral-500 mb-2">
        {t('다중 결재선 지정 (선택 시 직급순 자동 정렬)')}
      </label>
      <div className="flex gap-2 flex-wrap items-center mb-3">
        {selectedApproverIds.map((uid, index) => {
          const s = availableStaff.find((x) => x.id === uid);
          return (
            <div
              key={uid}
              className="flex items-center gap-1.5 bg-blue-50 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300 px-3 py-1.5 rounded-full text-xs font-bold border border-blue-200 dark:border-blue-800"
            >
              <span className="opacity-50 text-[10px]">{index + 1}{t('차')}</span>
              {s?.user_name} {s?.rank}
              <button
                type="button"
                onClick={() => onRemoveApprover(uid)}
                className="hover:text-red-500 ml-1"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}
        {selectedApproverIds.length === 0 && (
          <span className="text-xs text-neutral-400">
            {t('지정된 결재자가 없습니다. (바로 최종 확정됩니다.)')}
          </span>
        )}
      </div>
      <select
        value=""
        onChange={(e) => onSelectApprover(e.target.value)}
        className="w-full md:w-64 p-2 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-bold"
      >
        <option value="">{t('+ 결재자 추가 (동일 지점 상급자 / 본사 임원)')}</option>
        {availableStaff
          .filter((s) => !selectedApproverIds.includes(s.id))
          .map((s) => (
            <option key={s.id} value={s.id}>
              {s.branch !== branch ? `[${s.branch}] ` : ""}{s.user_name} {s.rank}
            </option>
          ))}
      </select>
    </div>
  );
}
