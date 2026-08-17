"use client";

import React from "react";
import { X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface BudgetModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  newAlloc: { department: string; amount: string };
  setNewAlloc: React.Dispatch<React.SetStateAction<{ department: string; amount: string }>>;
  isSubmitting: boolean;
}

export default function BudgetModal({
  isOpen,
  onClose,
  onSubmit,
  newAlloc,
  setNewAlloc,
  isSubmitting,
}: BudgetModalProps) {
  const { t } = useLanguage();

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3">
          <h3 className="font-extrabold text-lg text-neutral-900 dark:text-white">{t('신규 예산 할당')}</h3>
          <button 
            onClick={onClose}
            className="p-1 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label htmlFor="budgetmodal-input-1" className="block text-xs font-bold text-neutral-600 dark:text-neutral-400 mb-1">{t('부서/팀 명칭')}</label>
            <input id="budgetmodal-input-1"
              type="text"
              required
              value={newAlloc.department}
              onChange={(e) => setNewAlloc({ ...newAlloc, department: e.target.value })}
              placeholder={t('예: 영업본부, 연구소, 마케팅팀')}
              className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div>
            <label htmlFor="budgetmodal-input-2" className="block text-xs font-bold text-neutral-600 dark:text-neutral-400 mb-1">{t('총 할당 예산액 (원)')}</label>
            <input id="budgetmodal-input-2"
              type="number"
              required
              min={1}
              value={newAlloc.amount}
              onChange={(e) => setNewAlloc({ ...newAlloc, amount: e.target.value })}
              placeholder={t('예산액 입력')}
              className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500 font-mono"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-neutral-600 dark:text-neutral-300 bg-neutral-100 dark:bg-neutral-800 rounded-xl hover:bg-neutral-200"
            >
              {t('취소')}
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl shadow disabled:opacity-50"
            >
              {isSubmitting ? t('할당 중...') : t('예산 할당하기')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
