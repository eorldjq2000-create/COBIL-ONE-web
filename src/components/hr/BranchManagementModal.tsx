"use client";

import React, { useState } from 'react';
import { X, Edit2, Check, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useLanguage } from "@/contexts/LanguageContext";

interface BranchManagementModalProps {
  isOpen: boolean;
  onClose: () => void;
  companyBranches: string[];
  branchCodes: Record<string, string>;
  onAddBranch: (branchName: string) => Promise<void>;
  onDeleteBranch: (branchName: string) => Promise<void>;
  onRenameBranch: (oldName: string, newName: string) => Promise<void>;
}

export default function BranchManagementModal({
  isOpen,
  onClose,
  companyBranches,
  branchCodes,
  onAddBranch,
  onDeleteBranch,
  onRenameBranch,
}: BranchManagementModalProps) {
    const { t } = useLanguage();
  const [newBranchName, setNewBranchName] = useState("");
  const [editingBranch, setEditingBranch] = useState<string | null>(null);
  const [editingBranchName, setEditingBranchName] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleAdd = async () => {
    const trimmed = newBranchName.trim();
    if (!trimmed) return;
    if (companyBranches.includes(trimmed)) {
      toast.error("이미 존재하는 지점명입니다.");
      return;
    }
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      await onAddBranch(trimmed);
      setNewBranchName("");
    } catch (err: any) {
      toast.error(err.message || "지점 추가 실패");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRename = async (oldName: string) => {
    const trimmed = editingBranchName.trim();
    if (!trimmed || trimmed === oldName) {
      setEditingBranch(null);
      return;
    }
    if (companyBranches.includes(trimmed) && trimmed !== oldName) {
      toast.error("이미 존재하는 지점명입니다.");
      return;
    }
    try {
      await onRenameBranch(oldName, trimmed);
      setEditingBranch(null);
    } catch (err: any) {
      toast.error(err.message || "지점명 변경 실패");
    }
  };

  const handleDelete = async (branch: string) => {
    try {
      await onDeleteBranch(branch);
    } catch (err: any) {
      toast.error(err.message || "지점 삭제 실패");
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4 animate-in fade-in">
      <div className="bg-white dark:bg-neutral-900 rounded-2xl w-full max-w-md p-6 shadow-xl border border-gray-200 dark:border-neutral-800">
        <div className="flex items-center justify-between mb-6">
          <h3 className="text-lg font-extrabold text-gray-900 dark:text-white">{t('🏢 지점 개설 및 관리')}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 신규 지점 개설 인풋 */}
        <div className="flex gap-2 mb-6">
          <input
            type="text"
            value={newBranchName}
            onChange={e => setNewBranchName(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && !isSubmitting && handleAdd()}
            placeholder={t('새 지점 이름 입력 (예: 강남지점)')}
            className="flex-1 px-3 py-2 border border-gray-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent text-gray-800 dark:text-white focus:outline-none focus:border-indigo-500"
          />
          <button
            onClick={handleAdd}
            disabled={isSubmitting}
            className="px-4 py-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 font-bold text-sm whitespace-nowrap shadow-md shadow-indigo-500/20 disabled:opacity-50"
          >
            {isSubmitting ? "추가 중..." : t('추가')}</button>
        </div>

        {/* 등록된 지점 목록 */}
        <ul className="space-y-2 max-h-60 overflow-y-auto pr-1 custom-scrollbar">
          {companyBranches.length === 0 ? (
            <li className="text-center text-gray-400 text-sm py-4">{t('등록된 지점이 없습니다.')}</li>
          ) : (
            companyBranches.map(branch => (
              <li key={branch} className="flex items-center justify-between p-3 bg-gray-50 dark:bg-neutral-850 rounded-xl gap-2 border border-gray-100 dark:border-neutral-800">
                <div className="flex flex-col flex-1 min-w-0">
                  {editingBranch === branch ? (
                    <div className="flex items-center gap-1">
                      <input
                        autoFocus
                        type="text"
                        value={editingBranchName}
                        onChange={e => setEditingBranchName(e.target.value)}
                        onKeyDown={e => {
                          if (e.key === 'Enter') handleRename(branch);
                          if (e.key === 'Escape') setEditingBranch(null);
                        }}
                        className="flex-1 px-2.5 py-1 border border-indigo-400 dark:border-indigo-500 rounded-lg bg-white dark:bg-neutral-900 text-sm font-semibold text-gray-800 dark:text-white focus:outline-none"
                      />
                      <button
                        onClick={() => handleRename(branch)}
                        className="p-1.5 text-green-600 hover:bg-green-50 dark:hover:bg-green-950/30 rounded-lg"
                      >
                        <Check className="w-4 h-4" />
                      </button>
                      <button
                        onClick={() => setEditingBranch(null)}
                        className="p-1.5 text-gray-400 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-lg"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col">
                      <span className="text-sm font-bold text-gray-800 dark:text-white truncate">{branch}</span>
                      <span className="text-[10px] text-gray-400 font-mono tracking-wider truncate">
                        {t('코드:')}{branchCodes[branch] || "생성 중..."}
                      </span>
                    </div>
                  )}
                </div>

                {/* 지점 액션 버튼 */}
                {editingBranch !== branch && (
                  <div className="flex gap-1 shrink-0">
                    <button
                      onClick={() => {
                        setEditingBranch(branch);
                        setEditingBranchName(branch);
                      }}
                      className="p-1.5 text-gray-500 hover:bg-gray-200 dark:text-gray-400 dark:hover:bg-neutral-800 rounded-lg transition"
                      title={t('지점명 변경')}
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(branch)}
                      className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition"
                      title={t('지점 삭제')}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
