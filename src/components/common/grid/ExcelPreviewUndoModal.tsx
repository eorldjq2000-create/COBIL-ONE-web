'use client';

import React from 'react';
import { ClipboardPaste, Check, X, AlertTriangle, RotateCcw } from 'lucide-react';
import { ColumnMapping, ParseResult } from '@/lib/grid/clipboardGridParser';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';

interface ExcelPreviewUndoModalProps<T extends object> {
  isOpen: boolean;
  onClose: () => void;
  previewResult: ParseResult<T> | null;
  columnMappings: ColumnMapping<T>[];
  onApply: () => void;
}

export function ExcelPreviewUndoModal<T extends object>({
  isOpen,
  onClose,
  previewResult,
  columnMappings,
  onApply,
}: ExcelPreviewUndoModalProps<T>) {
  const { t } = useLanguage();
  if (!isOpen || !previewResult) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl max-w-2xl w-full p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 font-bold text-lg">
            <ClipboardPaste className="w-5 h-5" />
            <span>{t('엑셀 일괄 업로드')}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="text-sm text-slate-600 dark:text-slate-300 flex items-center justify-between">
          <div>
            {t('총')} <strong className="text-blue-600">{previewResult.totalRows}</strong>
            {t('개')} {t('항목')} 중 <strong className="text-emerald-600">{previewResult.validRows}</strong>
            {t('개')} {t('유효')}
          </div>
          {previewResult.validRows > 0 && (
            <span className="text-xs text-emerald-600 font-semibold bg-emerald-50 dark:bg-emerald-950 px-2 py-0.5 rounded-full">
              ✓ {t('가져오기 준비 완료')}
            </span>
          )}
        </div>

        {previewResult.errors.length > 0 && (
          <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-xl p-3 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold">{t('주의')}</div>
              <ul className="list-disc list-inside mt-1 space-y-0.5">
                {previewResult.errors.slice(0, 3).map((err, idx) => (
                  <li key={idx}>
                    {err.row}{t('행')}: {err.message}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        {/* 미리보기 샘플 테이블 */}
        <div className="max-h-48 overflow-y-auto border border-slate-200 dark:border-slate-800 rounded-xl text-xs">
          <div className="overflow-x-auto"><table className="w-full text-left">
            <thead className="bg-slate-50 dark:bg-slate-800/80 sticky top-0">
              <tr>
                {columnMappings.map((col) => (
                  <th key={String(col.key)} className="p-2 font-semibold">
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {previewResult.data.slice(0, 5).map((row, rIdx) => (
                <tr key={rIdx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                  {columnMappings.map((col) => (
                    <td key={String(col.key)} className="p-2 text-slate-600 dark:text-slate-300">
                      {String(row[col.key] ?? '-')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table></div>
        </div>

        <div className="flex justify-between items-center pt-2">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{t('되돌리기(취소)')}</span>
          </button>

          <button
            type="button"
            onClick={onApply}
            disabled={previewResult.validRows === 0}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white shadow-lg shadow-blue-500/20 disabled:opacity-50 transition-all"
          >
            <Check className="w-4 h-4" />
            <span>{previewResult.validRows}{t('개 항목 화면에 반영하기')}</span>
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
