"use client";

import React, { useState } from "react";
import { StaffUser, WorkType } from "@/hooks/useStaffManagement";
import { EffectivePermissionModal } from "./EffectivePermissionModal";
import { StaffTableRow } from "./StaffTableRow";
import { useApproveWithBranch } from "./useApproveWithBranch";
import { ApproveBranchModal } from "./ApproveBranchModal";
import { useLanguage } from "@/contexts/LanguageContext";
import { useStaffModuleSeats } from "@/hooks/staff/useStaffModuleSeats";
import type { ModuleId } from "@/lib/billing/seatTypes";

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
  const {
    requestApprove,
    modalUser,
    branchOptions: modalBranchOptions,
    confirm: handleConfirmApproveBranch,
    closeModal: handleCloseApproveModal,
    isSubmitting: isApprovingBranch,
  } = useApproveWithBranch(handleToggleApprove);
  const activeBranches = companyBranches.includes("본사") ? companyBranches : ["본사", ...companyBranches];
  const workTypes: WorkType[] = ["근무자", "알바", "프리랜서", "퇴직자"];

  const {
    seatStatus,
    subscribedModules,
    assignments,
    hasChanges,
    isSaving,
    toggleModule,
    saveAssignments,
  } = useStaffModuleSeats(staff, isMasterUser);

  const getModuleLabel = (m: string) => {
    const labels: Record<string, string> = {
      sales: t("영업"),
      finance: t("회계"),
      production: t("생산"),
      hr: t("인사"),
      approval: t("전자결재"),
      scm: t("SCM"),
      qms: t("QMS"),
      core: t("기본"),
    };
    return labels[m] || m;
  };

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden shadow-sm">
      {isMasterUser && (
        <div className="p-3 bg-gray-50 dark:bg-neutral-800/40 border-b border-gray-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-xs">
          <p className="text-gray-500 dark:text-neutral-400">
            {t("대표님이 업무 모듈을 쓰면 좌석을 사용합니다. 결제·회사 설정만 쓰면 모두 해제하세요.")}
          </p>
          {hasChanges && (
            <button
              type="button"
              onClick={saveAssignments}
              disabled={isSaving}
              className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white rounded-lg font-bold transition-all shadow-sm"
            >
              {isSaving ? t("저장 중...") : t("배정 저장")}
            </button>
          )}
        </div>
      )}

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
              {subscribedModules.map((m) => {
                const info = seatStatus?.modules?.[m];
                const used = info?.used ?? 0;
                const cap = info?.capacity ?? 0;
                return (
                  <th key={m} className="py-3.5 px-3 text-center">
                    <div>{getModuleLabel(m)}</div>
                    <div className="text-[10px] font-normal text-gray-400">{used}/{cap}</div>
                  </th>
                );
              })}
              <th className="py-3.5 px-4 text-right">{t("관리")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
            {staff.length === 0 ? (
              <tr>
                <td colSpan={8 + subscribedModules.length} className="py-8 text-center text-gray-400">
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
                  handleToggleApprove={requestApprove}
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
                  subscribedModules={subscribedModules}
                  assignedModules={assignments[user.uid]}
                  onToggleModule={toggleModule}
                  isModuleFull={(m: ModuleId) => {
                    const info = seatStatus?.modules?.[m];
                    return info ? info.used >= info.capacity : false;
                  }}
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

      {modalUser && (
        <ApproveBranchModal
          user={modalUser}
          branches={modalBranchOptions}
          onConfirm={handleConfirmApproveBranch}
          onClose={handleCloseApproveModal}
          isSubmitting={isApprovingBranch}
        />
      )}
    </div>
  );
}
