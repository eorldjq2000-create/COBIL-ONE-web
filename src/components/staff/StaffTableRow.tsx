"use client";

import React from "react";
import { StaffUser, WorkType } from "@/hooks/useStaffManagement";
import { RankWeight } from "@/contexts/AuthContext";
import { StaffRowActions } from "./StaffRowActions";
import { EmployeeIdCell } from "./EmployeeIdCell";
import { StaffModuleCells } from "./StaffModuleCells";
import { useLanguage } from "@/contexts/LanguageContext";
import { maskEmail } from "@/lib/security/masking";

interface StaffTableRowProps {
  user: StaffUser;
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
  setEffectiveUser: (user: StaffUser) => void;
  activeBranches: string[];
  workTypes: WorkType[];
  canManageEmployeeId?: boolean;
  subscribedModules?: import("@/lib/billing/seatTypes").ModuleId[];
  assignedModules?: import("@/lib/billing/seatTypes").ModuleId[];
  onToggleModule?: (uid: string, modId: import("@/lib/billing/seatTypes").ModuleId) => void;
  isModuleFull?: (modId: import("@/lib/billing/seatTypes").ModuleId) => boolean;
}

export function StaffTableRow({
  user,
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
  setEffectiveUser,
  activeBranches,
  workTypes,
  canManageEmployeeId = false,
  subscribedModules,
  assignedModules,
  onToggleModule,
  isModuleFull,
}: StaffTableRowProps) {
  const { t } = useLanguage();

  const targetWeight = RankWeight[user.rank || "사원"] || 1;
  const isTargetHigherOrEqual = !isMasterUser && myRankWeight <= targetWeight;
  const isRestrictedWorkType = ["퇴직자", "프리랜서", "알바"].includes(user.work_type || "");
  const canEditEmpId = (canManageEmployeeId || isDirectorOrAbove) && !isTargetHigherOrEqual;

  return (
    <tr className="hover:bg-gray-50/50 dark:hover:bg-neutral-800/30 transition-colors">
      <td className="py-3 px-4 font-bold text-gray-900 dark:text-white flex items-center gap-2">
        <span>{user.user_name}</span>
        {user.role === "master" && (
          <span className="px-1.5 py-0.5 bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 text-[10px] font-extrabold rounded">
            {t("대표")}
          </span>
        )}
      </td>
      <td className="py-3 px-4">
        <EmployeeIdCell
          user={user}
          canEdit={canEditEmpId}
          onEmployeeIdChange={handleEmployeeIdChange}
        />
      </td>
      <td className="py-3 px-4 text-gray-500 font-mono text-xs">{user.email ? maskEmail(user.email) : ""}</td>
      <td className="py-3 px-4">
        {isDirectorOrAbove && !isTargetHigherOrEqual ? (
          <select
            value={user.branch || "본사"}
            onChange={(e) => handleBranchChange(user, e.target.value)}
            className="bg-gray-50 dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 text-xs font-semibold rounded-lg px-2 py-1 outline-none cursor-pointer"
          >
            {activeBranches.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
        ) : (
          <span className="text-xs font-semibold text-gray-600 dark:text-gray-400">
            {user.branch || "본사"}
          </span>
        )}
      </td>
      <td className="py-3 px-4">
        {isRestrictedWorkType ? (
          <span className="text-xs font-semibold text-gray-400 cursor-not-allowed" title={t("퇴직자/프리랜서/알바는 직급이 사원으로 고정됩니다.")}>
            {t("사원")}
          </span>
        ) : isManagerOrAbove && !isTargetHigherOrEqual ? (
          <select
            value={user.rank || "사원"}
            onChange={(e) => handleRankChange(user, e.target.value)}
            className="bg-gray-50 dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 text-xs font-semibold rounded-lg px-2 py-1 outline-none cursor-pointer"
          >
            {["사원", "주임", "대리", "과장", "차장", "부장", "지점장", "이사", "대표"].map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
        ) : (
          <span className="text-xs font-semibold text-gray-600 dark:text-gray-400">
            {user.rank || "사원"}
          </span>
        )}
      </td>
      <td className="py-3 px-4">
        {isManagerOrAbove && !isTargetHigherOrEqual ? (
          <select
            value={user.work_type || "근무자"}
            onChange={(e) => handleWorkTypeChange(user, e.target.value as WorkType)}
            className="bg-gray-50 dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 text-xs font-semibold rounded-lg px-2 py-1 outline-none cursor-pointer"
          >
            {workTypes.map((wt) => (
              <option key={wt} value={wt}>{wt}</option>
            ))}
          </select>
        ) : (
          <span className="text-xs font-semibold text-gray-600 dark:text-gray-400">
            {user.work_type || "근무자"}
          </span>
        )}
      </td>
      <td className="py-3 px-4 text-center">
        {isManagerOrAbove && !isTargetHigherOrEqual ? (
          <button
            onClick={() => handleToggleApprove(user)}
            className={`px-2.5 py-1 text-xs font-bold rounded-full transition-colors ${
              user.is_approved
                ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400 hover:bg-emerald-100"
                : "bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400 hover:bg-amber-100"
            }`}
          >
            {user.is_approved ? t("승인됨") : t("대기중")}
          </button>
        ) : (
          <span className={`px-2.5 py-1 text-xs font-bold rounded-full ${
            user.is_approved
              ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400"
              : "bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400"
          }`}>
            {user.is_approved ? t("승인됨") : t("대기중")}
          </span>
        )}
      </td>
      {subscribedModules && subscribedModules.length > 0 && (
        <StaffModuleCells
          user={user}
          subscribedModules={subscribedModules}
          assignedModules={assignedModules}
          canEdit={isMasterUser}
          onToggle={(modId) => onToggleModule?.(user.uid, modId)}
          isModuleFull={isModuleFull}
        />
      )}
      <td className="py-3 px-4 text-right">
        <StaffRowActions
          user={user}
          isManagerOrAbove={isManagerOrAbove}
          isDirectorOrAbove={isDirectorOrAbove}
          isTargetHigherOrEqual={isTargetHigherOrEqual}
          setSarMember={setSarMember}
          setFeedbackMember={setFeedbackMember}
          setEffectiveUser={setEffectiveUser}
          setSelectedPermissionsUser={setSelectedPermissionsUser}
          handleRevokeStaff={handleRevokeStaff}
        />
      </td>
    </tr>
  );
}
