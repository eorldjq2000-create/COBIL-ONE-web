'use client';

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { EditableField } from './filingEditor.logic';
import type { BatchLineItem, ValidationErrorItem } from '@/hooks/hr/useFilingBatchEditor';

interface FilingEditorRowsProps {
  lines: BatchLineItem[];
  editableFields: EditableField[];
  errors: ValidationErrorItem[];
  readOnly?: boolean;
  onEdit: (uid: string, field: string, value: unknown) => void;
  onToggleExclude: (uid: string) => void;
  focusedField?: { uid: string; field: string } | null;
}

export default function FilingEditorRows({
  lines,
  editableFields,
  errors,
  readOnly = false,
  onEdit,
  onToggleExclude,
  focusedField,
}: FilingEditorRowsProps) {
  const { t } = useLanguage();

  const isFieldError = (uid: string, fieldKey: string) =>
    errors.some((e) => e.uid === uid && e.field === fieldKey);

  const renderFieldInput = (line: BatchLineItem, f: EditableField) => {
    const val = (line.supplement?.[f.key] as string) ?? '';
    const hasError = isFieldError(line.uid, f.key);
    const isFocused = focusedField?.uid === line.uid && focusedField?.field === f.key;
    const borderCls = hasError
      ? 'border-rose-500 focus:ring-rose-500 bg-rose-50/20'
      : isFocused
      ? 'border-blue-500 ring-1 ring-blue-500'
      : 'border-neutral-200 dark:border-neutral-700';

    if (f.codeTable) {
      const options = Array.isArray(f.codeTable)
        ? f.codeTable.map((opt) => ({ code: opt.code, label: opt.label }))
        : Object.entries(f.codeTable).map(([code, label]) => ({ code, label: String(label) }));

      return (
        <select
          value={val}
          disabled={readOnly || line.excluded}
          onChange={(e) => onEdit(line.uid, f.key, e.target.value)}
          className={`w-full min-h-[36px] px-2 py-1 text-xs rounded-lg border bg-white dark:bg-neutral-900 ${borderCls}`}
        >
          <option value="">{t('선택')}</option>
          {options.map((opt) => (
            <option key={opt.code} value={opt.code}>{opt.label} ({opt.code})</option>
          ))}
        </select>
      );
    }

    return (
      <input
        type="text"
        value={val}
        disabled={readOnly || line.excluded}
        onChange={(e) => onEdit(line.uid, f.key, e.target.value)}
        className={`w-full min-h-[36px] px-2.5 py-1 text-xs rounded-lg border bg-white dark:bg-neutral-900 ${borderCls}`}
      />
    );
  };

  return (
    <div className="space-y-3">
      {/* Desktop Table */}
      <div className="hidden sm:block overflow-x-auto rounded-2xl border border-neutral-200 dark:border-neutral-800">
        <table className="w-full text-left text-xs">
          <thead className="bg-neutral-50 dark:bg-neutral-900/50 text-neutral-400 border-b border-neutral-200 dark:border-neutral-800 font-medium">
            <tr>
              <th className="p-3 w-12 text-center">#</th>
              <th className="p-3 font-semibold">{t('성명')}</th>
              {editableFields.map((f) => (
                <th key={f.key} className="p-3 font-semibold min-w-[130px]">{f.header}</th>
              ))}
              <th className="p-3 font-semibold text-center w-20">{t('상태')}</th>
              <th className="p-3 font-semibold text-center w-24">{t('줄 관리')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
            {lines.map((line, idx) => (
              <tr key={line.uid} className={line.excluded ? 'opacity-40 bg-neutral-50/50 dark:bg-neutral-900/30' : ''}>
                <td className="p-3 text-center text-neutral-400 font-mono">{idx + 1}</td>
                <td className="p-3 font-semibold text-neutral-800 dark:text-neutral-200">
                  {line.employee_name || line.uid}
                </td>
                {editableFields.map((f) => (
                  <td key={f.key} className="p-2.5">{renderFieldInput(line, f)}</td>
                ))}
                <td className="p-3 text-center">
                  {line.excluded ? (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-neutral-200 dark:bg-neutral-700 text-neutral-600 dark:text-neutral-300">
                      {t('제외됨')}
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400">
                      {t('포함')}
                    </span>
                  )}
                </td>
                <td className="p-2 text-center">
                  <button
                    type="button"
                    disabled={readOnly}
                    onClick={() => onToggleExclude(line.uid)}
                    className={[
                      'min-h-[44px] min-w-[44px] px-2 py-1 text-xs font-semibold rounded-lg',
                      'hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-600 dark:text-neutral-300 transition-colors',
                    ].join(' ')}
                  >
                    {line.excluded ? t('다시 넣기') : '⊖ ' + t('줄 빼기')}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile Cards */}
      <div className="sm:hidden space-y-2.5">
        {lines.map((line, idx) => (
          <div
            key={`mobile-${line.uid}`}
            className={`p-3.5 rounded-2xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-2.5 ${
              line.excluded ? 'opacity-40' : ''
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono text-neutral-400">#{idx + 1}</span>
                <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200">
                  {line.employee_name || line.uid}
                </span>
              </div>
              <button
                type="button"
                disabled={readOnly}
                onClick={() => onToggleExclude(line.uid)}
                className="min-h-[44px] px-2 text-xs font-semibold text-neutral-600 dark:text-neutral-400"
              >
                {line.excluded ? t('다시 넣기') : '⊖ ' + t('줄 빼기')}
              </button>
            </div>

            {editableFields.length > 0 && (
              <div className="space-y-2 pt-1 border-t border-neutral-100 dark:border-neutral-800">
                {editableFields.map((f) => (
                  <div key={`m-field-${f.key}`} className="space-y-1">
                    <label className="text-[11px] font-medium text-neutral-500">{f.header}</label>
                    {renderFieldInput(line, f)}
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
