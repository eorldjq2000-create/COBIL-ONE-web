'use client';

import React from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';

export interface MilestoneDraft {
  name: string;
  target_date: string;
}

interface MilestonesSectionProps {
  milestones: MilestoneDraft[];
  onAdd: () => void;
  onRemove: (idx: number) => void;
  onChange: (idx: number, field: 'name' | 'target_date', value: string) => void;
}

export default function ProjectCreateMilestonesSection({
  milestones,
  onAdd,
  onRemove,
  onChange,
}: MilestonesSectionProps) {
  const { t } = useLanguage();

  return (
    <div className="space-y-2 pt-2 border-t border-neutral-100 dark:border-neutral-800">
      <div className="flex items-center justify-between">
        <span className="font-semibold text-neutral-700 dark:text-neutral-300">{t('주요 마일스톤')}</span>
        <button
          type="button"
          onClick={onAdd}
          className="flex items-center gap-1 text-xs text-blue-600 dark:text-blue-400 hover:underline cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{t('추가')}</span>
        </button>
      </div>

      {milestones.map((m, idx) => (
        <div key={idx} className="flex items-center gap-2">
          <input
            type="text"
            value={m.name}
            onChange={(e) => onChange(idx, 'name', e.target.value)}
            placeholder={t('마일스톤명')}
            className="flex-1 px-3 py-1.5 rounded-lg bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white"
          />
          <input
            type="date"
            value={m.target_date}
            onChange={(e) => onChange(idx, 'target_date', e.target.value)}
            className="w-32 px-2 py-1.5 rounded-lg bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 text-neutral-900 dark:text-white font-mono"
          />
          <button type="button" onClick={() => onRemove(idx)} className="text-neutral-400 hover:text-rose-500 cursor-pointer">
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      ))}
    </div>
  );
}
