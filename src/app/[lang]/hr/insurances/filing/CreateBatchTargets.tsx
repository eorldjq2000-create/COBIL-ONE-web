'use client';

import React, { useMemo } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import {
  type CandidateItem,
  type SettlementCandidate,
  candidatesFor,
  yearsOfSelection,
} from './filingEditor.logic';
import type { EventMark, FilingAgency, FilingBatchKind } from './filingBatch.logic';
import type { InsuranceEvent, InsuranceStatus } from '@/lib/hr/insurance/types';

interface CreateBatchTargetsProps {
  kind: FilingBatchKind;
  agency: FilingAgency;
  period?: string;
  marks?: EventMark[];
  events?: InsuranceEvent[];
  statuses?: InsuranceStatus[];
  settlements?: SettlementCandidate[];
  existingIds?: string[];
  selected: CandidateItem[];
  onSelectionChange: (selected: CandidateItem[]) => void;
  disabled?: boolean;
}

export default function CreateBatchTargets({
  kind,
  agency,
  marks = [],
  events = [],
  statuses = [],
  settlements = [],
  existingIds = [],
  selected,
  onSelectionChange,
  disabled = false,
}: CreateBatchTargetsProps) {
  const { t } = useLanguage();

  const candidates = useMemo(() => {
    const list = candidatesFor(kind, { events, statuses, settlements, marks, agency });
    if (existingIds.length === 0) return list;
    const existingSet = new Set(existingIds);
    return list.map((c) => {
      if (existingSet.has(c.key) || existingSet.has(c.uid)) {
        return { ...c, disabled: true, disabledReason: t('이미 묶음에 포함됨') };
      }
      return c;
    });
  }, [kind, agency, events, statuses, settlements, marks, existingIds, t]);

  const selectedKeys = useMemo(() => new Set(selected.map((s) => s.key)), [selected]);
  const selectedYears = useMemo(() => yearsOfSelection(selected), [selected]);
  const isMixedYears = (kind === 'ACQ' || kind === 'LOSE') && selectedYears.size > 1;

  const toggleTarget = (c: CandidateItem) => {
    if (c.disabled || disabled) return;
    if (selectedKeys.has(c.key)) {
      onSelectionChange(selected.filter((s) => s.key !== c.key));
    } else {
      onSelectionChange([...selected, c]);
    }
  };

  const selectAll = () => {
    const available = candidates.filter((c) => !c.disabled);
    onSelectionChange(available);
  };

  const deselectAll = () => {
    onSelectionChange([]);
  };

  // Group by year for ACQ/LOSE
  const groups = useMemo(() => {
    if (kind !== 'ACQ' && kind !== 'LOSE') {
      return [{ title: null, items: candidates }];
    }
    const map = new Map<string, CandidateItem[]>();
    for (const c of candidates) {
      const yr = c.year || t('연도 미지정');
      if (!map.has(yr)) map.set(yr, []);
      map.get(yr)!.push(c);
    }
    return Array.from(map.entries()).map(([yr, items]) => {
      const kindLabel = kind === 'ACQ' ? t('취득') : t('상실');
      return {
        title: `${yr}년 ${kindLabel} ${items.length}명`,
        items,
      };
    });
  }, [candidates, kind, t]);

  return (
    <div className="space-y-3 text-xs">
      <div className="p-3 rounded-xl bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300">
        {t('실제 사건만 신고합니다. 시험을 위해 입사·퇴사를 만들지 마세요.')}
      </div>

      {isMixedYears && (
        <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900 text-rose-700 dark:text-rose-300 font-semibold">
          ⚠️ {t('연도별로 따로 만드세요')}
        </div>
      )}

      <div className="flex items-center justify-between gap-2">
        <span className="font-semibold text-neutral-700 dark:text-neutral-300">
          {t('선택됨')}: {selected.length} / {candidates.length}{t('명')}
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={selectAll}
            className="min-h-[44px] px-2.5 py-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
          >
            {t('전체 선택')}
          </button>
          <span className="text-neutral-300">|</span>
          <button
            type="button"
            disabled={disabled}
            onClick={deselectAll}
            className="min-h-[44px] px-2.5 py-1 text-xs font-semibold text-neutral-500 hover:underline"
          >
            {t('선택 해제')}
          </button>
        </div>
      </div>

      <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
        {candidates.length === 0 ? (
          <div className="py-8 text-center text-neutral-400">{t('신고 대상이 없습니다')}</div>
        ) : (
          groups.map((group, gIdx) => (
            <div key={`group-${gIdx}`} className="space-y-1.5">
              {group.title && (
                <div className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400 px-1 pt-1">
                  {group.title}
                </div>
              )}
              <div className="divide-y divide-neutral-100 dark:divide-neutral-800 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900">
                {group.items.map((c) => {
                  const isChecked = selectedKeys.has(c.key);
                  return (
                    <label
                      key={c.key}
                      className={`min-h-[44px] flex items-center justify-between p-3 gap-2 cursor-pointer transition-colors ${
                        c.disabled
                          ? 'opacity-40 cursor-not-allowed bg-neutral-50/50 dark:bg-neutral-800/30'
                          : isChecked
                          ? 'bg-blue-50/50 dark:bg-blue-950/20'
                          : 'hover:bg-neutral-50 dark:hover:bg-neutral-800/50'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <input
                          type="checkbox"
                          disabled={c.disabled || disabled}
                          checked={isChecked}
                          onChange={() => toggleTarget(c)}
                          className="w-4 h-4 rounded text-blue-600 focus:ring-blue-500"
                        />
                        <span className="font-semibold text-neutral-800 dark:text-neutral-200">{c.name}</span>
                        {c.date && <span className="text-neutral-400 text-[11px] font-mono">({c.date})</span>}
                      </div>

                      {c.disabledReason && (
                        <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                          {c.disabledReason}
                        </span>
                      )}
                    </label>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
