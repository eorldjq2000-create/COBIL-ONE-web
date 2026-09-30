'use client';

import React from 'react';
import { FileSpreadsheet, X } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import ModalPortal from '@/components/common/ModalPortal';

interface ExcelManualPasteModalProps {
  isOpen: boolean;
  onClose: () => void;
  manualText: string;
  onManualTextChange: (text: string) => void;
  onParse: () => void;
}

export function ExcelManualPasteModal({
  isOpen,
  onClose,
  manualText,
  onManualTextChange,
  onParse,
}: ExcelManualPasteModalProps) {
  const { t } = useLanguage();
  if (!isOpen) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-3xl shadow-2xl max-w-lg w-full p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2 text-emerald-600 font-bold text-base">
            <FileSpreadsheet className="w-5 h-5" />
            <span>{t('엑셀 데이터 수동 붙여넣기')}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1 rounded-lg"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-slate-500">
          {t('엑셀에서 복사(Ctrl+C)한 표 영역을 아래 텍스트 상자에 붙여넣고(Ctrl+V) [데이터 검증] 버튼을 눌러주세요.')}
        </p>

        <textarea
          value={manualText}
          onChange={(e) => onManualTextChange(e.target.value)}
          placeholder="품목코드&#9;품목명&#9;규격&#9;수량&#10;ITEM-001&#9;베어링&#9;10mm&#9;500"
          rows={6}
          className="w-full p-3 font-mono text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"
        />

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            {t('취소')}
          </button>
          <button
            type="button"
            onClick={onParse}
            className="px-4 py-2 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-500/20"
          >
            {t('데이터 검증 및 미리보기')}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
