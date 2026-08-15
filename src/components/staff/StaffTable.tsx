"use client";

import React, { useState } from "react";
import { StaffUser, WorkType } from "@/hooks/useStaffManagement";
import { EffectivePermissionModal } from "./EffectivePermissionModal";
import { StaffTableRow } from "./StaffTableRow";
import { useLanguage } from "@/contexts/LanguageContext";

export interface StaffTableProps {
  staff: StaffUser[];
  myRankWeight: number;
  isMasterUser: boolean;
  isManagerOrAbove: boolean;
  isDirectorOrAbove: boolean;
  handleToggleApprove: (user: StaffUser) => void;
  handleWorkTypeChange: (user: StaffUser, type: WorkType) => void;
  handleRankChange: (user: StaffUser, rank: string) => void;
  handleEmployeeIdChange?: (user: StaffUser, employee_id: string) => void;
  handleBranchChange: (user: StaffUser, branch: string) => void;
  handleRevokeStaff: (uid: string, name: string) => void;
  setSelectedPermissionsUser: (user: StaffUser) => void;
  setSarMember: (user: StaffUser) => void;
  setFeedbackMember: (user: StaffUser) => void;
  companyBranches: string[];
  canManageEmployeeId?: boolean;
}

export function StaffTable({
  staff,
  myRankWeight,
  isMasterUser,
  isManagerOrAbove,
  isDirectorOrAbove,
  handleToggleApprove,
  handleWorkTypeChange,
  handleRankChange,
  handleEmployeeIdChange,
  handleBranchChange,
  handleRevokeStaff,
  setSelectedPermissionsUser,
  setSarMember,
  setFeedbackMember,
  companyBranches,
  canManageEmployeeId = false,
}: StaffTableProps) {
  const { t } = useLanguage();
  const [effectiveUser, setEffectiveUser] = useState<StaffUser | null>(null);
  const activeBranches = companyBranches.includes("본사") ? companyBranches : ["본사", ...companyBranches];
  const workTypes: WorkType[] = ["근무자", "알바", "프리랜서", "퇴직자"];

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm whitespace-nowrap">
          <thead className="bg-gray-50 dark:bg-neutral-800/50 border-b border-gray-200 dark:border-neutral-800 text-xs font-bold text-gray-500 uppercase tracking-wider">
            <tr>
              <th className="py-3.5 px-4">{t("이름")}</th>
              <th className="py-3.5 px-4">{t("사번")}</th>
              <th className="py-3.5 px-4">{t("이메일")}</th>
              <th className="py-3.5 px-4">{t("지점")}</th>
              <th className="py-3.5 px-4">{t("직급")}</th>
              <th className="py-3.5 px-4">{t("근무 형태")}</th>
              <th className="py-3.5 px-4 text-center">{t("승인 상태")}</th>
              <th className="py-3.5 px-4 text-right">{t("관리")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
            {staff.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-8 text-center text-gray-400">
                  {t("등록된 구성원이 없습니다.")}
                </td>
              </tr>
            ) : (
              staff.map((user) => (
                <StaffTableRow
                  key={user.uid}
                  user={user}
                  myRankWeight={myRankWeight}
                  isMasterUser={isMasterUser}
                  isManagerOrAbove={isManagerOrAbove}
                  isDirectorOrAbove={isDirectorOrAbove}
                  handleToggleApprove={handleToggleApprove}
                  handleWorkTypeChange={handleWorkTypeChange}
                  handleRankChange={handleRankChange}
                  handleEmployeeIdChange={handleEmployeeIdChange}
                  handleBranchChange={handleBranchChange}
                  handleRevokeStaff={handleRevokeStaff}
                  setSelectedPermissionsUser={setSelectedPermissionsUser}
                  setSarMember={setSarMember}
                  setFeedbackMember={setFeedbackMember}
                  setEffectiveUser={setEffectiveUser}
                  activeBranches={activeBranches}
                  workTypes={workTypes}
                  canManageEmployeeId={canManageEmployeeId}
                />
              ))
            )}
          </tbody>
        </table>
      </div>

      <EffectivePermissionModal
        user={effectiveUser}
        onClose={() => setEffectiveUser(null)}
      />
    </div>
  );
}
