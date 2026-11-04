'use client';

import React from 'react';
import { CheckSquare, Square } from 'lucide-react';
import { RESTORE_CHECKLIST_STEPS } from '@/lib/restoreDrillUtils';

interface DrillChecklistSectionProps {
  checklist: boolean[];
  onToggle: (index: number) => void;
}

export function DrillChecklistSection({
  checklist,
  onToggle,
}: DrillChecklistSectionProps) {
  return (
    <div className="space-y-2 bg-neutral-50 dark:bg-neutral-800/50 p-4 rounded-2xl border border-neutral-200 dark:border-neutral-700">
      <span className="font-semibold text-neutral-700 dark:text-neutral-300 block mb-1">
        DPA 필수 점검 체크리스트 (5단계 모두 필수)
      </span>
      {RESTORE_CHECKLIST_STEPS.map((step, idx) => (
        <label
          key={step}
          onClick={() => onToggle(idx)}
          className="flex items-center gap-2.5 cursor-pointer text-neutral-800 dark:text-neutral-200 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors py-0.5"
        >
          {checklist[idx] ? (
            <CheckSquare className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
          ) : (
            <Square className="w-4 h-4 text-neutral-400 shrink-0" />
          )}
          <span>{step}</span>
        </label>
      ))}
    </div>
  );
}
