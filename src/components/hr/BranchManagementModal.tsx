"use client";

import React, { useState } from 'react';
import { createPortal } from 'react-dom';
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

    try {
      setIsSubmitting(true);
      await onAddBranch(trimmed);
      setNewBranchName("");
      toast.success(`지점 '${trimmed}' 추가 완료`);
    } catch (e: any) {
      toast.error(e.message || "지점 추가 중 오류 발생");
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
    if (companyBranches.includes(trimmed)) {
      toast.error("이미 존재하는 지점명입니다.");
      return;
    }
    if (isSubmitting) return;

    try {
      setIsSubmitting(true);
      await onRenameBranch(oldName, trimmed);
      setEditingBranch(null);
      toast.success(`'${oldName}' -> '${trimmed}' 변경 완료`);
    } catch (e: any) {
      toast.error(e.message || "지점명 변경 중 오류 발생");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (branchName: string) => {
    if (branchName === "본사") {
      toast.error("본사 지점은 삭제할 수 없습니다.");
      return;
    }
    if (!confirm(`정말 '${branchName}' 지점을 삭제하시겠습니까?`)) return;
    if (isSubmitting) return;

    try {
      setIsSubmitting(true);
      await onDeleteBranch(branchName);
      toast.success(`지점 '${branchName}' 삭제 완료`);
    } catch (e: any) {
      toast.error(e.message || "지점 삭제 중 오류 발생");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl w-full max-w-md p-6 shadow-xl">
        <div className="flex justify-between items-center mb-5 border-b border-gray-100 dark:border-neutral-800 pb-3">
          <h3 className="text-base font-bold text-gray-900 dark:text-white flex items-center gap-2">
            {t('지점/사업장 목록 관리')}
          </h3>
          <button
            onClick={onClose}
            className="p-1 rounded-lg text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 hover:bg-gray-100 dark:hover:bg-neutral-800 transition"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 새 지점 추가 입력 */}
        <div className="flex gap-2 mb-6">
          <input
            type="text"
            value={newBranchName}
            onChange={(e) => setNewBranchName(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
            placeholder={t('새 지점명 입력 (예: 부산지점)')}
            className="flex-1 px-3 py-2 text-sm bg-gray-50 dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 rounded-xl text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <button
            onClick={handleAdd}
            disabled={isSubmitting || !newBranchName.trim()}
            className="px-4 py-2 text-sm font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl disabled:opacity-50 transition shrink-0"
          >
            {t('추가')}
          </button>
        </div>

        {/* 지점 리스트 */}
        <ul className="space-y-2 max-h-60 overflow-y-auto pr-1">
          {companyBranches.length === 0 ? (
            <li className="text-center py-4 text-xs text-gray-400">등록된 지점이 없습니다.</li>
          ) : (
            companyBranches.map((branch) => (
              <li
                key={branch}
                className="flex items-center justify-between p-3 bg-gray-50 dark:bg-neutral-800/60 border border-gray-100 dark:border-neutral-800 rounded-xl"
              >
                <div className="flex items-center gap-2 overflow-hidden flex-1 mr-2">
                  {editingBranch === branch ? (
                    <div className="flex items-center gap-1.5 flex-1">
                      <input
                        type="text"
                        value={editingBranchName}
                        onChange={(e) => setEditingBranchName(e.target.value)}
                        onKeyDown={(e) => e.key === 'Enter' && handleRename(branch)}
                        className="flex-1 px-2 py-1 text-xs bg-white dark:bg-neutral-900 border border-indigo-500 rounded-lg text-gray-900 dark:text-white focus:outline-none"
                        autoFocus
                      />
                      <button
                        onClick={() => handleRename(branch)}
                        className="p-1 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition"
                      >
                        <Check className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <span className="text-sm font-bold text-gray-800 dark:text-gray-200 truncate">
                        {branch}
                      </span>
                      {branchCodes[branch] && (
                        <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 bg-gray-200 dark:bg-neutral-700 text-gray-600 dark:text-gray-300 rounded shrink-0">
                          {branchCodes[branch]}
                        </span>
                      )}
                    </>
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
                      className="p-1.5 text-gray-500 hover:text-indigo-600 dark:text-gray-400 dark:hover:text-indigo-400 transition"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(branch)}
                      className="p-1.5 text-gray-500 hover:text-red-600 dark:text-gray-400 dark:hover:text-red-400 transition"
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
    </div>,
    document.body
  );
}
