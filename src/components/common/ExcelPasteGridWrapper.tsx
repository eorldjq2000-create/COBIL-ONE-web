'use client';

import React, { useState, useEffect, ReactNode } from 'react';
import { parseClipboardText, ColumnMapping, ParseResult } from '@/lib/grid/clipboardGridParser';
import { useLanguage } from '@/contexts/LanguageContext';
import { FileSpreadsheet } from 'lucide-react';
import { toast } from 'sonner';
import { ExcelManualPasteModal } from './grid/ExcelManualPasteModal';
import { ExcelPreviewUndoModal } from './grid/ExcelPreviewUndoModal';

interface ExcelPasteGridWrapperProps<T extends object> {
  children: ReactNode;
  columnMappings: ColumnMapping<T>[];
  onPasteSuccess: (rows: Partial<T>[]) => void;
  disabled?: boolean;
  showManualButton?: boolean;
}

export default function ExcelPasteGridWrapper<T extends object>({
  children,
  columnMappings,
  onPasteSuccess,
  disabled = false,
  showManualButton = true,
}: ExcelPasteGridWrapperProps<T>) {
  const { t } = useLanguage();
  const [previewResult, setPreviewResult] = useState<ParseResult<T> | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [manualText, setManualText] = useState('');

  useEffect(() => {
    if (disabled) return;

    const handlePaste = (e: ClipboardEvent) => {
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

  const handleManualParse = () => {
    if (!manualText.trim()) {
      toast.info(t('엑셀 데이터를 입력창에 붙여넣어 주세요.'));
      return;
    }

    const result = parseClipboardText<T>(manualText, columnMappings);
    if (result.data.length > 0) {
      setPreviewResult(result);
      setIsManualModalOpen(false);
      setIsOpen(true);
      setManualText('');
    } else {
      toast.error(t('오류가 발생했습니다.'));
    }
  };

  const handleApply = () => {
    if (previewResult && previewResult.data.length > 0) {
      onPasteSuccess(previewResult.data);
      toast.success(`${previewResult.data.length}건의 데이터가 성공적으로 반영되었습니다.`);
      setIsOpen(false);
      setPreviewResult(null);
    }
  };

  const handleCancelUndo = () => {
    setIsOpen(false);
    setPreviewResult(null);
    toast.info(t('엑셀 붙여넣기가 취소되었습니다.'));
  };

  return (
    <div className="relative">
      {/* 상단 수동 엑셀 붙여넣기 툴바 버튼 */}
      {showManualButton && (
        <div className="flex justify-end mb-2">
          <button
            type="button"
            onClick={() => setIsManualModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 transition-colors shadow-sm"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{t('엑셀 복사/붙여넣기')}</span>
          </button>
        </div>
      )}

      {children}

      <ExcelManualPasteModal
        isOpen={isManualModalOpen}
        onClose={() => setIsManualModalOpen(false)}
        manualText={manualText}
        onManualTextChange={setManualText}
        onParse={handleManualParse}
      />

      <ExcelPreviewUndoModal
        isOpen={isOpen}
        onClose={handleCancelUndo}
        previewResult={previewResult}
        columnMappings={columnMappings}
        onApply={handleApply}
      />
    </div>
  );
}
