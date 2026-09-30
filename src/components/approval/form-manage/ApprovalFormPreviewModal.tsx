"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { XCircle } from 'lucide-react';
import { FormItem } from './types';
import ModalPortal from '@/components/common/ModalPortal';

interface ApprovalFormPreviewModalProps {
  previewForm: FormItem | null;
  onClose: () => void;
}

export function ApprovalFormPreviewModal({
  previewForm,
  onClose,
}: ApprovalFormPreviewModalProps) {
  const { t } = useLanguage();

  if (!previewForm) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4 animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-2xl w-full max-w-lg border border-gray-200 dark:border-neutral-800 overflow-hidden">
        <div className="flex items-center justify-between p-5 border-b dark:border-neutral-850">
          <h3 className="font-extrabold text-base text-gray-900 dark:text-white">
            {t(previewForm.title)} {t('미리보기')}
          </h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition">
            <XCircle className="w-5 h-5" />
          </button>
        </div>
        <div className="p-5 space-y-4 text-xs">
          <div className="p-3 bg-gray-50 dark:bg-neutral-950 rounded-xl border border-gray-150 dark:border-neutral-800 space-y-2">
            <div className="font-bold text-gray-700 dark:text-gray-300">
              {t('문서 종류')}: <span className="text-indigo-600">{previewForm.doc_type}</span>
            </div>
            <div className="font-bold text-gray-700 dark:text-gray-300">
              {t('설명')}: {previewForm.desc}
            </div>
            {previewForm.default_approval_line && (
              <div className="font-bold text-gray-700 dark:text-gray-300">
                {t('기정 결재선')}: {previewForm.default_approval_line.map((s: any) => s.rank).join(' -> ')}
              </div>
            )}
          </div>
          <div className="h-32 bg-gray-50 dark:bg-neutral-950 rounded-xl border border-dashed border-gray-300 dark:border-neutral-700 flex flex-col items-center justify-center gap-2 text-gray-400 font-bold">
            <span>[{t('기안 양식 입력 필드 영역')}]</span>
            <span className="text-[10px] font-normal text-gray-500">
              {t('본 양식 선택 시 기안서 폼 템플릿이 자동으로 로드됩니다.')}
            </span>
          </div>
        </div>
        <div className="p-4 border-t dark:border-neutral-800 flex justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 bg-gray-100 text-gray-700 dark:bg-neutral-800 dark:text-gray-300 rounded-lg text-xs font-bold"
          >
            {t('닫기')}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
