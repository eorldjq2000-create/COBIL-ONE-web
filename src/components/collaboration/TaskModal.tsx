"use client";

import React from "react";
import { X } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import ModalPortal from '@/components/common/ModalPortal';

interface TaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  newTitle: string;
  setNewTitle: (val: string) => void;
  newAssignee: string;
  setNewAssignee: (val: string) => void;
  newDueDate: string;
  setNewDueDate: (val: string) => void;
  newBranchId?: string;
  setNewBranchId?: (val: string) => void;
  branches?: { id: string; name: string }[];
  isSubmitting: boolean;
}

export default function TaskModal({
  isOpen,
  onClose,
  onSubmit,
  newTitle,
  setNewTitle,
  newAssignee,
  setNewAssignee,
  newDueDate,
  setNewDueDate,
  newBranchId = "공통",
  setNewBranchId,
  branches = [],
  isSubmitting,
}: TaskModalProps) {
  const { t } = useLanguage();

  if (!isOpen) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 w-full max-w-md shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-800 pb-3">
          <h3 className="font-extrabold text-lg text-neutral-900 dark:text-white">{t('신규 팀 Task 등록')}</h3>
          <button 
            onClick={onClose}
            className="p-1 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label htmlFor="taskmodal-input-1" className="block text-xs font-bold text-neutral-600 dark:text-neutral-400 mb-1">{t('Task 업무 제목')}</label>
            <input id="taskmodal-input-1"
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder={t('예: 2026 하반기 수발주 및 재고 실사 계획 수립')}
              className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label htmlFor="taskmodal-input-2" className="block text-xs font-bold text-neutral-600 dark:text-neutral-400 mb-1">{t('담당자')}</label>
            <input id="taskmodal-input-2"
              type="text"
              value={newAssignee}
              onChange={(e) => setNewAssignee(e.target.value)}
              placeholder={t('담당자 이름 또는 부서명')}
              className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label htmlFor="taskmodal-select-3" className="block text-xs font-bold text-neutral-600 dark:text-neutral-400 mb-1">{t('담당 지점')}</label>
            <select id="taskmodal-select-3" 
              value={newBranchId} 
              onChange={(e) => setNewBranchId && setNewBranchId(e.target.value)} 
              className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="공통">{t('전사 공통')}</option>
              {branches.map(b => (
                <option key={b.id} value={b.id}>{b.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="taskmodal-input-4" className="block text-xs font-bold text-neutral-600 dark:text-neutral-400 mb-1">{t('마감 일자')}</label>
            <input id="taskmodal-input-4"
              type="date"
              value={newDueDate}
              onChange={(e) => setNewDueDate(e.target.value)}
              className="w-full px-3 py-2 text-sm bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"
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
              className="px-4 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow disabled:opacity-50"
            >
              {isSubmitting ? t('등록 중...') : t('등록하기')}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
