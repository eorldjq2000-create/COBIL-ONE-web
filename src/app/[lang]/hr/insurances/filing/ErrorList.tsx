'use client';

import React, { useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { messageFor } from './filingErrors.logic';
import type { ValidationErrorItem } from '@/hooks/hr/useFilingBatchEditor';

interface ErrorListProps {
  errors: ValidationErrorItem[];
  warnings: ValidationErrorItem[];
  onFocusField?: (uid: string, field: string) => void;
}

export default function ErrorList({ errors, warnings, onFocusField }: ErrorListProps) {
  const { t } = useLanguage();
  const [collapsed, setCollapsed] = useState(false);

  const total = errors.length + warnings.length;
  if (total === 0) return null;

  const errorItemCls = [
    'flex items-start justify-between gap-2 p-2.5 rounded-xl cursor-pointer transition-colors',
    'bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200/60 dark:border-rose-900/40',
    'text-rose-700 dark:text-rose-300 hover:bg-rose-100/60',
  ].join(' ');

  const warningItemCls = [
    'flex items-start justify-between gap-2 p-2.5 rounded-xl cursor-pointer transition-colors',
    'bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-900/40',
    'text-amber-700 dark:text-amber-300 hover:bg-amber-100/60',
  ].join(' ');

  return (
    <div className="rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 overflow-hidden text-xs">
      <div className="flex items-center justify-between p-3.5 bg-neutral-50/70 dark:bg-neutral-800/40 border-b border-neutral-100 dark:border-neutral-800">
        <div className="flex items-center gap-2 font-semibold text-neutral-800 dark:text-neutral-200">
          <span>⚠️</span>
          <span>
            {t('오류 {e}건 · 경고 {w}건')
              .replace('{e}', String(errors.length))
              .replace('{w}', String(warnings.length))}
          </span>
        </div>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="min-h-[44px] px-2 text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300 font-medium"
        >
          {collapsed ? t('목록 펼치기') : t('목록 접기')}
        </button>
      </div>

      {!collapsed && (
        <div className="p-3 space-y-2 max-h-56 overflow-y-auto">
          {errors.map((err, idx) => (
            <div
              key={`err-${err.uid}-${err.field}-${idx}`}
              onClick={() => onFocusField?.(err.uid, err.field)}
              className={errorItemCls}
            >
              <div className="flex items-center gap-2">
                <span className="font-bold text-rose-600">[오류]</span>
                <span className="font-medium text-neutral-500">줄 {err.row}:</span>
                <span>{messageFor(err.code)}</span>
              </div>
              <span className="text-[10px] text-rose-500 font-mono underline shrink-0">{err.field}</span>
            </div>
          ))}

          {warnings.map((warn, idx) => (
            <div
              key={`warn-${warn.uid}-${warn.field}-${idx}`}
              onClick={() => onFocusField?.(warn.uid, warn.field)}
              className={warningItemCls}
            >
              <div className="flex items-center gap-2">
                <span className="font-bold text-amber-600">[경고]</span>
                <span className="font-medium text-neutral-500">줄 {warn.row}:</span>
                <span>{messageFor(warn.code)}</span>
              </div>
              <span className="text-[10px] text-amber-500 font-mono underline shrink-0">{warn.field}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
