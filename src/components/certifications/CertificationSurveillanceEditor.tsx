"use client";

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Plus, Trash2 } from 'lucide-react';

interface CertificationSurveillanceEditorProps {
  survDates: string[];
  onChange: (dates: string[]) => void;
}

export function CertificationSurveillanceEditor({
  survDates,
  onChange,
}: CertificationSurveillanceEditorProps) {
  const { t } = useLanguage();
  const [newSurvDate, setNewSurvDate] = useState('');

  const handleAddSurvDate = () => {
    if (newSurvDate && /^\d{4}-\d{2}-\d{2}$/.test(newSurvDate) && !survDates.includes(newSurvDate)) {
      onChange([...survDates, newSurvDate].sort());
      setNewSurvDate('');
    }
  };

  const handleRemoveSurvDate = (d: string) => {
    onChange(survDates.filter((item) => item !== d));
  };

  return (
    <div>
      <label className="block text-xs font-medium text-neutral-600 dark:text-neutral-400 mb-1">
        {t('사후심사일 목록')}
      </label>
      <div className="flex gap-2 mb-2">
        <input
          type="date"
          value={newSurvDate}
          onChange={(e) => setNewSurvDate(e.target.value)}
          className="flex-1 px-3 py-1.5 text-xs rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800 text-neutral-900 dark:text-white"
        />
        <button
          type="button"
          onClick={handleAddSurvDate}
          className="px-3 py-1.5 text-xs bg-neutral-100 dark:bg-neutral-800 rounded font-medium flex items-center gap-1 hover:bg-neutral-200"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{t('추가')}</span>
        </button>
      </div>
      {survDates.length > 0 && (
        <div className="flex flex-wrap gap-1.5 p-2 bg-neutral-50 dark:bg-neutral-800/40 rounded border border-neutral-200 dark:border-neutral-800">
          {survDates.map((d) => (
            <span
              key={d}
              className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded bg-white dark:bg-neutral-700 border border-neutral-200 dark:border-neutral-600 text-neutral-800 dark:text-neutral-200"
            >
              {d}
              <button
                type="button"
                onClick={() => handleRemoveSurvDate(d)}
                className="text-neutral-400 hover:text-rose-500"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
