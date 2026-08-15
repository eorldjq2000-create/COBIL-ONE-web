"use client";

import React from 'react';
import { X } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";

interface ApproverLineSelectorProps {
  availableStaff: any[];
  selectedApproverIds: string[];
  onSelectApprover: (uid: string) => void;
  onRemoveApprover: (uid: string) => void;
  userBranch?: string;
}

export function ApproverLineSelector({
  availableStaff,
  selectedApproverIds,
  onSelectApprover,
  onRemoveApprover,
  userBranch
}: ApproverLineSelectorProps) {
  const { t } = useLanguage();

  return (
    <div className="border border-indigo-100 dark:border-indigo-900/30 rounded-2xl p-4 bg-indigo-50/50 dark:bg-indigo-900/10">
      <label className="block text-xs font-bold text-indigo-700 dark:text-indigo-400 mb-2">
        {t('다중 결재선 지정 (직급순 자동 정렬)')}
      </label>
      <div className="flex gap-2 flex-wrap items-center mb-3">
        {selectedApproverIds.map((uid, index) => {
          const s = availableStaff.find(x => x.id === uid);
          return (
            <div key={uid} className="flex items-center gap-1.5 bg-indigo-100 dark:bg-indigo-800 text-indigo-800 dark:text-indigo-200 px-3 py-1.5 rounded-full text-xs font-bold border border-indigo-200 dark:border-indigo-700">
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
          availableStaff.length > 0 ? (
            <span className="text-xs text-red-500 font-bold">{t('결재자를 1명 이상 추가해주세요.')}</span>
          ) : (
            <span className="text-xs text-amber-600 dark:text-amber-400 font-bold">
              {t('💡 지정할 동료가 없는 1인 기업은 대표님 단독 승인으로 처리됩니다.')}
            </span>
          )
        )}
      </div>
      <select 
        value="" 
        onChange={e => onSelectApprover(e.target.value)} 
        className="w-full p-2 rounded-xl border border-gray-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 text-xs font-bold text-gray-700 dark:text-gray-300"
      >
        <option value="">{t('+ 결재자 추가 (동일 지점 상급자 / 본사 임원)')}</option>
        {availableStaff.filter(s => !selectedApproverIds.includes(s.id)).map(s => (
          <option key={s.id} value={s.id}>
            {s.branch !== userBranch ? `[${s.branch}] ` : ''}{s.user_name} {s.rank}
          </option>
        ))}
      </select>
    </div>
  );
}
