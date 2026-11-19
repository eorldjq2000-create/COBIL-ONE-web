"use client";

import React, { useState } from "react";
import { useAuth, RankWeight } from "@/contexts/AuthContext";
import { useStaffManagement } from "@/hooks/useStaffManagement";
import BranchManagementModal from "./hr/BranchManagementModal";
import TransferRequestModal from "./hr/TransferRequestModal";
import { StaffTable } from "./staff/StaffTable";
import { StaffEditModal } from "./staff/StaffEditModal";
import { CompanyCodeCard } from "./staff/CompanyCodeCard";
import { TransferAlertBanner } from "./staff/TransferAlertBanner";
import { StaffManagementTabs } from "./staff/StaffManagementTabs";
import { exportStaffToExcel } from "./staff/exportStaffExcel";
import { StaffInviteImportModal } from "./staff/invites/StaffInviteImportModal";
import { useLanguage } from "@/contexts/LanguageContext";

export default function StaffManagement() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [mgmtTab, setMgmtTab] = useState<"rank" | "dept" | "mbo" | "invites">("rank");
  const [showInviteModal, setShowInviteModal] = useState(false);
  const {
    staff,
    selectedPermissionsUser,
    setSelectedPermissionsUser,
    customPermissions,
    setCustomPermissions,
    permTab,
    setPermTab,
    isUpdatingPermissions,
    permissionsLoadState,
    companyBranches,
    branchCodes,
    showBranchModal,
    setShowBranchModal,
    transfers,
    showTransferModal,
    setShowTransferModal,
    copyCompanyCode,
    handleAddBranch,
    handleRenameBranch,
    handleDeleteBranch,
    handleRequestTransfer,
    handleAcceptTransfer,
    handleRejectTransfer,
    handleBranchChange,
    handleSavePermissions,
    handleToggleApprove,
    handleWorkTypeChange,
    handleRankChange,
    handleEmployeeIdChange,
    handleRevokeStaff,
  } = useStaffManagement();

  const myRankWeight = RankWeight[appUser?.rank || "사원"];
  const isManagerOrAbove = myRankWeight >= RankWeight["부장"];
  const isBranchManager = myRankWeight === RankWeight["지점장"];
  const isDirectorOrAbove = myRankWeight >= RankWeight["이사"] || appUser?.role === "master";
  const isMasterUser = appUser?.role === "master";
  const isMasterOrAdmin = appUser?.role === "master" || appUser?.role === "admin";

  return (
    <div className="space-y-6">
      {/* 회사 식별 코드 및 지점 개설 제어부 */}
      {isManagerOrAbove && (
        <CompanyCodeCard
          company_code={appUser?.company_code ?? undefined}
          isDirectorOrAbove={isDirectorOrAbove}
          onOpenBranchModal={() => setShowBranchModal(true)}
          onCopyCompanyCode={copyCompanyCode}
        />
      )}

      {/* 인사이동 발령 요청 알림판 */}
      {(isBranchManager || isDirectorOrAbove) && (
        <TransferAlertBanner
          transfers={transfers}
          isDirectorOrAbove={isDirectorOrAbove}
          userBranch={appUser?.branch ?? undefined}
          onAcceptTransfer={handleAcceptTransfer}
          onRejectTransfer={handleRejectTransfer}
        />
      )}

      {/* 임직원 관리 및 목록 */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b dark:border-neutral-800 pb-3">
          <div>
            <h3 className="font-extrabold text-gray-800 dark:text-gray-100 flex items-center gap-2">
              👥 {t("임직원 권한 승인 및 관리")}
            </h3>
            <span className="text-xs text-gray-400">
              * {t("신규 승인 및 지점별 권한을 설정할 수 있습니다.")}
            </span>
          </div>
          <div className="flex items-center gap-2">
            {isMasterOrAdmin && (
              <button
                type="button"
                onClick={() => setShowInviteModal(true)}
                className={[
                  "px-3 py-1.5 bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/30 dark:hover:bg-blue-900/50",
                  "text-blue-700 dark:text-blue-400 text-xs font-bold rounded-lg transition-colors",
                  "border border-blue-200 dark:border-blue-800/50 flex items-center gap-1 shadow-sm",
                ].join(" ")}
              >
                📤 {t("엑셀로 직원 등록")}
              </button>
            )}
            {isDirectorOrAbove && (
              <button
                onClick={() => exportStaffToExcel(staff, false)}
                className={[
                  "px-3 py-1.5 bg-green-50 hover:bg-green-100 dark:bg-green-900/30 dark:hover:bg-green-900/50",
                  "text-green-700 dark:text-green-400 text-xs font-bold rounded-lg transition-colors",
                  "border border-green-200 dark:border-green-800/50 flex items-center gap-1 shadow-sm",
                ].join(" ")}
              >
                📥 {t("엑셀 다운로드")}
              </button>
            )}
          </div>
        </div>

        {/* 권한 및 조직 관리 섹션 (탭) */}
        <StaffManagementTabs
          mgmtTab={mgmtTab}
          setMgmtTab={setMgmtTab}
          isDirectorOrAbove={isDirectorOrAbove}
          isBranchManager={isBranchManager}
          companyBranches={companyBranches}
          staff={staff}
          appUser={appUser}
          onOpenImportModal={() => setShowInviteModal(true)}
        />

        <StaffTable
          staff={staff}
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
          setSarMember={() => {}}
          setFeedbackMember={() => {}}
          companyBranches={companyBranches}
          canManageEmployeeId={appUser?.custom_permissions?.canManageEmployeeId === true}
        />
      </div>

      {/* 권한 편집 모달 */}
      <StaffEditModal
        selectedPermissionsUser={selectedPermissionsUser}
        setSelectedPermissionsUser={setSelectedPermissionsUser}
        customPermissions={customPermissions}
        setCustomPermissions={setCustomPermissions}
        permTab={permTab}
        setPermTab={setPermTab}
        isUpdatingPermissions={isUpdatingPermissions}
        permissionsLoadState={permissionsLoadState}
        handleSavePermissions={handleSavePermissions}
        companyBranches={companyBranches}
      />

      {/* 지점 관리 모달 */}
      <BranchManagementModal
        isOpen={showBranchModal}
        onClose={() => setShowBranchModal(false)}
        companyBranches={companyBranches}
        branchCodes={branchCodes}
        onAddBranch={handleAddBranch}
        onDeleteBranch={handleDeleteBranch}
        onRenameBranch={handleRenameBranch}
      />

      {/* 인사이동 모달 */}
      <TransferRequestModal
        isOpen={!!showTransferModal}
        onClose={() => setShowTransferModal(null)}
        staffUser={showTransferModal}
        companyBranches={companyBranches}
        isDirectorOrAbove={isDirectorOrAbove}
        onSubmit={handleRequestTransfer}
      />

      <StaffInviteImportModal
        isOpen={showInviteModal}
        onClose={() => setShowInviteModal(false)}
      />
    </div>
  );
}
