"use client";

import React from "react";
import { Settings2, Trash2, ShieldCheck, MessageSquareQuote, Eye } from "lucide-react";
import { StaffUser } from "@/hooks/useStaffManagement";
import { useLanguage } from "@/contexts/LanguageContext";

interface StaffRowActionsProps {
  user: StaffUser;
  isManagerOrAbove: boolean;
  isDirectorOrAbove: boolean;
  isTargetHigherOrEqual: boolean;
  setSarMember: (user: StaffUser) => void;
  setFeedbackMember: (user: StaffUser) => void;
  setEffectiveUser: (user: StaffUser) => void;
  setSelectedPermissionsUser: (user: StaffUser) => void;
  handleRevokeStaff: (uid: string, name: string) => void;
}

export function StaffRowActions({
  user,
  isManagerOrAbove,
  isDirectorOrAbove,
  isTargetHigherOrEqual,
  setSarMember,
  setFeedbackMember,
  setEffectiveUser,
  setSelectedPermissionsUser,
  handleRevokeStaff,
}: StaffRowActionsProps) {
  const { t } = useLanguage();

  return (
    <div className="flex items-center justify-end gap-1.5">
      {isManagerOrAbove && (
        <>
          <button
            onClick={() => setSarMember(user)}
            className="p-1.5 text-xs text-indigo-600 hover:bg-indigo-50 dark:hover:bg-neutral-800 rounded-lg transition-colors flex items-center gap-1 font-bold"
            title={t("SAR 역량 분석")}
          >
            <ShieldCheck className="w-4 h-4" /> {t("SAR")}
          </button>
          <button
            onClick={() => setFeedbackMember(user)}
            className="p-1.5 text-xs text-purple-600 hover:bg-purple-50 dark:hover:bg-neutral-800 rounded-lg transition-colors flex items-center gap-1 font-bold"
            title={t("4A 피드백 작성")}
          >
            <MessageSquareQuote className="w-4 h-4" /> {t("4A")}
          </button>
        </>
      )}
      {isDirectorOrAbove && !isTargetHigherOrEqual && (
        <>
          <button
            onClick={() => setEffectiveUser(user)}
            className="p-1.5 text-xs text-emerald-600 hover:bg-emerald-50 dark:hover:bg-neutral-800 rounded-lg transition-colors flex items-center gap-1 font-semibold"
            title={t("실효 권한 보기")}
          >
            <Eye className="w-4 h-4" /> {t("실효권한")}
          </button>
          <button
            onClick={() => setSelectedPermissionsUser(user)}
            className="p-1.5 text-xs text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-lg transition-colors flex items-center gap-1 font-semibold"
            title={t("커스텀 권한 설정")}
          >
            <Settings2 className="w-4 h-4" /> {t("권한")}
          </button>
        </>
      )}
      {isDirectorOrAbove && !isTargetHigherOrEqual && user.role !== "master" && (
        <button
          onClick={() => handleRevokeStaff(user.uid, user.user_name)}
          className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors"
          title={t("퇴사 / 접근 차단")}
        >
          <Trash2 className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
