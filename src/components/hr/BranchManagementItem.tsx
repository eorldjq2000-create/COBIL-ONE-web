"use client";

import React from 'react';
import { Edit2, Check, Trash2 } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";

interface BranchManagementItemProps {
  branch: string;
  branchCode?: string;
  isMaster?: boolean;
  isReissuing?: boolean;
  onReissueCode?: (branchName: string) => void;
  editingBranch: string | null;
  editingBranchName: string;
  setEditingBranch: (b: string | null) => void;
  setEditingBranchName: (b: string) => void;
  handleRename: (oldName: string) => void;
  handleDelete: (branchName: string) => void;
}

export function BranchManagementItem({
  branch,
  branchCode,
  isMaster,
  isReissuing,
  onReissueCode,
  editingBranch,
  editingBranchName,
  setEditingBranch,
  setEditingBranchName,
  handleRename,
  handleDelete,
}: BranchManagementItemProps) {
  const { t } = useLanguage();
  const isEditing = editingBranch === branch;

  return (
    <li className="flex items-center justify-between p-3 bg-gray-50 dark:bg-neutral-800/60 border border-gray-100 dark:border-neutral-800 rounded-xl">
      <div className="flex items-center gap-2 overflow-hidden flex-1 mr-2">
        {isEditing ? (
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
            {branchCode && (
              <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 bg-gray-200 dark:bg-neutral-700 text-gray-600 dark:text-gray-300 rounded shrink-0">
                {branchCode}
              </span>
            )}
          </>
        )}
      </div>

      {/* 지점 액션 버튼 */}
      {!isEditing && (
        <div className="flex items-center gap-1 shrink-0">
          {isMaster && (
            <button
              type="button"
              disabled={isReissuing}
              onClick={() => onReissueCode?.(branch)}
              className="px-2 py-1 text-xs font-medium text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 rounded-lg disabled:opacity-50 transition"
              title={t('코드 재발급')}
            >
              {isReissuing ? t('재발급 중...') : t('코드 재발급')}
            </button>
          )}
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
  );
}
