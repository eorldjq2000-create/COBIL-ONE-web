'use client';

import React, { useState, useEffect, ReactNode } from 'react';
import { parseClipboardText, ColumnMapping, ParseResult } from '@/lib/grid/clipboardGridParser';
import { useLanguage } from '@/contexts/LanguageContext';
import { ClipboardPaste, Check, X, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';

interface ExcelPasteGridWrapperProps<T extends object> {
  children: ReactNode;
  columnMappings: ColumnMapping<T>[];
  onPasteSuccess: (rows: Partial<T>[]) => void;
  disabled?: boolean;
}

export default function ExcelPasteGridWrapper<T extends object>({
  children,
  columnMappings,
  onPasteSuccess,
  disabled = false,
}: ExcelPasteGridWrapperProps<T>) {
  const { t } = useLanguage();
  const [previewResult, setPreviewResult] = useState<ParseResult<T> | null>(null);
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    if (disabled) return;

    const handlePaste = (e: ClipboardEvent) => {
      // 텍스트 input/textarea 내부에서의 일반 붙여넣기는 간섭하지 않음
      const target = e.target as HTMLElement;
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
        return;
      }

      const text = e.clipboardData?.getData('text/plain');
      if (!text || (!text.includes('\t') && !text.includes('\n'))) {
        return;
      }

      e.preventDefault();
      const result = parseClipboardText<T>(text, columnMappings);

      if (result.data.length > 0) {
        setPreviewResult(result);
        setIsOpen(true);
      } else {
        toast.error(t('오류가 발생했습니다.'));
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [columnMappings, disabled, t]);

  const handleApply = () => {
    if (previewResult && previewResult.data.length > 0) {
      onPasteSuccess(previewResult.data);
      toast.success(`${previewResult.data.length}건의 데이터가 성공적으로 반영되었습니다.`);
      setIsOpen(false);
      setPreviewResult(null);
    }
  };

  return (
    <div className="relative">
      {children}

      {/* 붙여넣기 미리보기 확인 모달 */}
      {isOpen && previewResult && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl max-w-2xl w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2 text-blue-600 dark:text-blue-400 font-bold text-lg">
                <ClipboardPaste className="w-5 h-5" />
                <span>{t('엑셀 일괄 업로드')}</span>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="text-sm text-slate-600 dark:text-slate-300">
              {t('총')} <strong className="text-blue-600">{previewResult.totalRows}</strong>
              {t('개')} {t('항목')} 중 <strong className="text-emerald-600">{previewResult.validRows}</strong>
              {t('개')} {t('유효')}
            </div>

            {previewResult.errors.length > 0 && (
              <div className="bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 rounded-xl p-3 text-xs text-amber-800 dark:text-amber-300 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">{t('주의')}</div>
                  <ul className="list-disc list-inside mt-1 space-y-0.5">
                    {previewResult.errors.slice(0, 3).map((err, idx) => (
                      <li key={idx}>
                        {err.row} {err.column}: {err.message}
                      </li>
                    ))}
                    {previewResult.errors.length > 3 && (
                      <li>...{t('외')} {previewResult.errors.length - 3}{t('건')}</li>
                    )}
                  </ul>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                {t('취소')}
              </button>
              <button
                type="button"
                onClick={handleApply}
                disabled={previewResult.validRows === 0}
                className="px-4 py-2 rounded-xl text-sm font-medium bg-blue-600 hover:bg-blue-700 text-white flex items-center gap-1.5 shadow-md shadow-blue-500/20 disabled:opacity-50 transition"
              >
                <Check className="w-4 h-4" />
                {t('저장')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
