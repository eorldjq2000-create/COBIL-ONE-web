"use client";

import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { toast } from 'sonner';
import { StaffUser } from '@/hooks/useStaffManagement';
import { useLanguage } from "@/contexts/LanguageContext";

interface TransferRequestModalProps {
  isOpen: boolean;
  onClose: () => void;
  staffUser: StaffUser | null;
  companyBranches: string[];
  isDirectorOrAbove: boolean;
  onSubmit: (targetBranch: string) => Promise<void>;
}

export default function TransferRequestModal({
  isOpen,
  onClose,
  staffUser,
  companyBranches,
  isDirectorOrAbove,
  onSubmit,
}: TransferRequestModalProps) {
    const { t } = useLanguage();
  const [transferTargetBranch, setTransferTargetBranch] = useState("");

  const handleSubmit = async () => {
    if (!staffUser || !transferTargetBranch) return;

    if (transferTargetBranch === staffUser.branch) {
      toast.error("동일한 지점으로는 이동할 수 없습니다.");
      return;
    }

    try {
      await onSubmit(transferTargetBranch);
      onClose();
      setTransferTargetBranch("");
    } catch (err: any) {
      toast.error(err.message || "인사이동 처리에 실패했습니다.");
    }
  };

  if (!isOpen || !staffUser) return null;

  return createPortal(
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl w-full max-w-sm p-6 shadow-xl border border-gray-200 dark:border-neutral-800">
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-lg font-bold text-gray-900 dark:text-white">{t('직원 지점 인사이동')}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="mb-4">
          <p className="text-sm text-neutral-600 dark:text-neutral-400 leading-relaxed">
            <span className="font-extrabold text-indigo-600 dark:text-indigo-400">[{staffUser.user_name}]</span> {t('직원을 발령할 지점을 선택해주세요.')}</p>
          <div className="mt-2 text-xs bg-gray-50 dark:bg-neutral-850 p-2.5 rounded-lg border border-gray-150 dark:border-neutral-800 flex justify-between">
            <span className="text-gray-500">{t('현재 소속:')}</span>
            <span className="font-bold text-gray-800 dark:text-white">{staffUser.branch || '본사'}</span>
          </div>
        </div>

        {/* 목적지 지점 선택 */}
        <select
          value={transferTargetBranch}
          onChange={e => setTransferTargetBranch(e.target.value)}
          className="w-full mb-6 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg bg-transparent text-sm text-gray-800 dark:text-white focus:outline-none focus:border-indigo-500"
        >
          <option value="">{t('-- 발령 지점 선택 --')}</option>
          {companyBranches
            .filter(b => b !== (staffUser.branch || '본사'))
            .map(b => (
              <option key={b} value={b}>{b}</option>
            ))
          }
        </select>

        {/* 확인 버튼 */}
        <div className="flex gap-2 justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-bold text-neutral-600 bg-neutral-100 hover:bg-neutral-200 dark:text-neutral-300 dark:bg-neutral-800 dark:hover:bg-neutral-700 rounded-lg transition"
          >
            {t('취소')}</button>
          <button
            onClick={handleSubmit}
            disabled={!transferTargetBranch}
            className="px-4 py-2 text-sm font-bold text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition"
          >
            {isDirectorOrAbove ? "즉시 이동 (권한 초기화)" : "이동 승인 요청"}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

