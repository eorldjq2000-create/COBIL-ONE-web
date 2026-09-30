'use client';

import React from 'react';
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from '@/components/common/ModalPortal';

interface SupportTicketModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  setTitle: (val: string) => void;
  content: string;
  setContent: (val: string) => void;
  onSubmit: () => void;
  isSubmitting: boolean;
}

export default function SupportTicketModal({
  isOpen,
  onClose,
  title,
  setTitle,
  content,
  setContent,
  onSubmit,
  isSubmitting,
}: SupportTicketModalProps) {
  const { t } = useLanguage();

  if (!isOpen) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 w-full max-w-xl rounded-2xl shadow-xl overflow-hidden animate-in zoom-in-95">
        <div className="p-6 border-b border-neutral-100 dark:border-neutral-800">
          <h2 className="text-xl font-bold text-neutral-900 dark:text-white">{t('1:1 문의 접수')}</h2>
          <p className="text-sm text-neutral-500 mt-1">{t('요금제 문의, 오류 신고, 기타 제안사항을 남겨주세요.')}</p>
        </div>
        
        <div className="p-6 space-y-4">
          <div>
            <label htmlFor="supportticketmodal-input-1" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('제목')}</label>
            <input id="supportticketmodal-input-1"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('문의 제목을 입력하세요')}
              className="w-full px-4 py-3 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-neutral-900 dark:text-white"
            />
          </div>

          <div>
            <label htmlFor="supportticketmodal-textarea-2" className="block text-sm font-medium text-neutral-700 dark:text-neutral-300 mb-1">{t('문의 내용')}</label>
            <textarea id="supportticketmodal-textarea-2"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={t('문의하실 내용을 상세히 적어주시면 더 빠르고 정확한 답변이 가능합니다.')}
              rows={8}
              className="w-full px-4 py-3 bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:ring-2 focus:ring-blue-500 outline-none text-neutral-900 dark:text-white resize-none"
            />
          </div>
        </div>

        <div className="p-6 bg-neutral-50 dark:bg-neutral-900 border-t border-neutral-100 dark:border-neutral-800 flex justify-end gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2 font-medium text-neutral-700 dark:text-neutral-300 bg-white dark:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 rounded-xl hover:bg-neutral-50 dark:hover:bg-neutral-700 transition-colors"
          >
            {t('취소')}
          </button>
          <button
            onClick={onSubmit}
            disabled={isSubmitting}
            className="px-4 py-2 font-bold text-white bg-blue-600 rounded-xl hover:bg-blue-700 transition-colors shadow-sm disabled:opacity-50"
          >
            {isSubmitting ? t('접수 중...') : t('문의 접수하기')}
          </button>
        </div>
      </div>
    </div>
    </ModalPortal>
  );
}
