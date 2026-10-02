"use client";

import React from "react";
import RankPermissionMatrix from "./RankPermissionMatrix";
import DepartmentManagementSection from "./DepartmentManagementSection";
import MboPeriodManagementSection from "./MboPeriodManagementSection";
import { StaffInviteList } from "./invites/StaffInviteList";
import { useLanguage } from "@/contexts/LanguageContext";
import { StaffUser } from "@/hooks/useStaffManagement";

interface StaffManagementTabsProps {
  mgmtTab: "rank" | "dept" | "mbo" | "invites";
  setMgmtTab: (tab: "rank" | "dept" | "mbo" | "invites") => void;
  isDirectorOrAbove: boolean;
  isBranchManager: boolean;
  companyBranches: string[];
  staff: StaffUser[];
  appUser: any;
  onOpenImportModal?: () => void;
}

export function StaffManagementTabs({
  mgmtTab,
  setMgmtTab,
  isDirectorOrAbove,
  isBranchManager,
  companyBranches,
  staff,
  appUser,
  onOpenImportModal,
}: StaffManagementTabsProps) {
  const { t } = useLanguage();
  const isMasterOrAdmin = appUser?.role === "master" || appUser?.role === "admin";

  return (
    <div className="border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden bg-white dark:bg-neutral-900 shadow-sm">
      <div className="flex border-b border-gray-200 dark:border-neutral-800 bg-gray-50 dark:bg-neutral-900/50 px-3">
        <button
          type="button"
          onClick={() => setMgmtTab("rank")}
          className={`py-3 px-4 text-xs font-bold border-b-2 transition-colors ${
            mgmtTab === "rank"
              ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
              : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400"
          }`}
        >
          {t("직급별 권한")}
        </button>
        <button
          type="button"
          onClick={() => setMgmtTab("dept")}
          className={`py-3 px-4 text-xs font-bold border-b-2 transition-colors ${
            mgmtTab === "dept"
              ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
              : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400"
          }`}
        >
          {t("부서별 권한")}
        </button>
        {isDirectorOrAbove && (
          <button
            type="button"
            onClick={() => setMgmtTab("mbo")}
            className={`py-3 px-4 text-xs font-bold border-b-2 transition-colors ${
              mgmtTab === "mbo"
                ? "border-purple-600 text-purple-600 dark:text-purple-400"
                : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400"
            }`}
          >
            {t("MBO 평가기간 관리")}
          </button>
        )}
        {isMasterOrAdmin && (
          <button
            type="button"
            onClick={() => setMgmtTab("invites")}
            className={`py-3 px-4 text-xs font-bold border-b-2 transition-colors ${
              mgmtTab === "invites"
                ? "border-blue-600 text-blue-600 dark:text-blue-400"
                : "border-transparent text-gray-500 hover:text-gray-700 dark:text-gray-400"
            }`}
          >
            {t("초대 목록")}
          </button>
        )}
      </div>
      <div className="p-3">
        {mgmtTab === "rank" ? (
          <RankPermissionMatrix />
        ) : mgmtTab === "dept" ? (
          <DepartmentManagementSection
            canManage={isBranchManager || isDirectorOrAbove}
            companyBranches={companyBranches}
            staff={staff}
            appUser={appUser}
          />
        ) : mgmtTab === "mbo" ? (
          <MboPeriodManagementSection isDirectorOrAbove={isDirectorOrAbove} />
        ) : (
          <StaffInviteList isMasterOrAdmin={isMasterOrAdmin} onOpenImportModal={onOpenImportModal} />
        )}
      </div>
    </div>
  );
}
