"use client";

import React, { useState } from "react";
import { X, Building2 } from "lucide-react";
import ModalPortal from "@/components/common/ModalPortal";
import { useLanguage } from "@/contexts/LanguageContext";
import { StaffUser } from "@/hooks/useStaffManagement";
import { HQ_BRANCH_UID } from "@/lib/branch/branchScope";
import { BranchOption } from "./approveWithBranch.logic";

export interface ApproveBranchModalProps {
  user: StaffUser;
  branches: BranchOption[];
  onConfirm: (branchUid: string) => void;
  onClose: () => void;
  isSubmitting: boolean;
}

export function ApproveBranchModal({
  user,
  branches,
  onConfirm,
  onClose,
  isSubmitting,
}: ApproveBranchModalProps) {
  const { t } = useLanguage();
  const [selectedUid, setSelectedUid] = useState<string>("");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUid || isSubmitting) return;
    onConfirm(selectedUid);
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-[9999] bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
        <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-2xl max-w-md w-full shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150">
          <div className="flex items-center justify-between p-5 border-b border-gray-200 dark:border-neutral-800 bg-gray-50 dark:bg-neutral-900/50">
            <div className="flex items-center space-x-2">
              <Building2 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <h3 className="font-bold text-gray-900 dark:text-gray-100 text-base">
                {user.user_name} {t("님 승인")}
              </h3>
            </div>
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="p-1 rounded-lg hover:bg-gray-200 dark:hover:bg-neutral-800 text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors disabled:opacity-50"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-5">
            <div>
              <p className="text-xs text-gray-500 dark:text-neutral-400">
                {t("직원이 소속될 지점을 선택해 주세요.")}
              </p>
            </div>

            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {branches.map((b) => {
                const isSelected = selectedUid === b.uid;
                return (
                  <label
                    key={b.uid}
                    className={`flex items-center gap-3 p-3 rounded-xl border cursor-pointer transition-all ${
                      isSelected
                        ? "border-blue-500 bg-blue-50/50 dark:bg-blue-950/20 text-blue-600 dark:text-blue-400 font-medium"
                        : "border-gray-200 dark:border-neutral-800 hover:bg-gray-50 dark:hover:bg-neutral-800/50 text-gray-700 dark:text-neutral-300"
                    }`}
                  >
                    <input
                      type="radio"
                      name="branchSelection"
                      value={b.uid}
                      checked={isSelected}
                      onChange={() => setSelectedUid(b.uid)}
                      disabled={isSubmitting}
                      className="w-4 h-4 text-blue-600 focus:ring-blue-500 border-gray-300 dark:border-neutral-700"
                    />
                    <span className="text-sm">
                      {b.uid === HQ_BRANCH_UID ? t("본사") : b.label}
                    </span>
                  </label>
                );
              })}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-gray-100 dark:border-neutral-800">
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="px-4 py-2 text-sm text-gray-600 dark:text-neutral-300 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-lg transition-colors disabled:opacity-50"
              >
                {t("취소")}
              </button>
              <button
                type="submit"
                disabled={!selectedUid || isSubmitting}
                className="px-4 py-2 text-sm bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg font-bold transition-all shadow-sm"
              >
                {isSubmitting ? t("승인 처리 중...") : t("승인")}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
