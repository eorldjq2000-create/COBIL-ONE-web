"use client";

import React, { useState } from "react";
import { useAuth, RankWeight } from "@/contexts/AuthContext";
import { useStaffManagement, StaffUser, WorkType } from "@/hooks/useStaffManagement";
import BranchManagementModal from "./hr/BranchManagementModal";
import TransferRequestModal from "./hr/TransferRequestModal";
import { StaffTable } from "./staff/StaffTable";
import { StaffEditModal } from "./staff/StaffEditModal";
import RankPermissionMatrix from "./staff/RankPermissionMatrix";
import DepartmentManagementSection from "./staff/DepartmentManagementSection";
import MboPeriodManagementSection from "./staff/MboPeriodManagementSection";
import { Building2, ChevronUp, ChevronDown, UserCog, Settings2, Trash2, Copy, ShieldCheck, MessageSquareQuote } from "lucide-react";
import { toast } from "sonner";
import { SarExtractionModal } from "@/app/[lang]/hr/recruiting/components/SarExtractionModal";
import { Feedback4AModal } from "@/app/[lang]/hr/evaluation/components/Feedback4AModal";

export default function StaffManagement() {
  const { appUser } = useAuth();
  const [sarMember, setSarMember] = useState<StaffUser | null>(null);
  const [feedbackMember, setFeedbackMember] = useState<StaffUser | null>(null);
  const [mgmtTab, setMgmtTab] = useState<"rank" | "dept" | "mbo">("rank");
  const {
    staff,
    selectedPermissionsUser,
    setSelectedPermissionsUser,
    customPermissions,
    setCustomPermissions,
    permTab,
    setPermTab,
    isUpdatingPermissions,
    setIsUpdatingPermissions,
    companyBranches,
    branchCodes,
    showBranchModal,
    setShowBranchModal,
    transfers,
    showTransferModal,
    setShowTransferModal,
    expandedBranchSections,
    setExpandedBranchSections,
    copyCompanyCode,
    handleApproveStaff,
    handleRevokeStaff,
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
    handleEmployeeIdChange
  } = useStaffManagement();

  const company_code_str = appUser?.company_code || '';
  const myRankWeight = RankWeight[appUser?.rank || "사원"];
  const isManagerOrAbove = myRankWeight >= RankWeight["부장"];
  const isBranchManager = myRankWeight === RankWeight["지점장"];
  const isDirectorOrAbove = myRankWeight >= RankWeight["이사"] || appUser?.role === "master";
  const isMasterUser = appUser?.role === 'master';

  const handleExportExcel = (filterMarketingOnly = false) => {
    const BOM = "\uFEFF";
    const headers = ["이름", "이메일", "지점", "직급", "근무형태", "승인여부", "마케팅동의", "동의일시"];
    const targetStaff = filterMarketingOnly ? staff.filter(s => s.marketing_consent) : staff;
    
    const rows = targetStaff.map(s => {
      let consentDateStr = '-';
      if (s.marketing_consent_date) {
        if (s.marketing_consent_date.toDate) {
          consentDateStr = s.marketing_consent_date.toDate().toISOString().split('T')[0];
        } else if (typeof s.marketing_consent_date === 'string') {
          consentDateStr = s.marketing_consent_date.split('T')[0];
        }
      }
      return [
        s.user_name,
        s.email,
        s.branch || '본사',
        s.rank || '사원',
        s.work_type || '근무자',
        s.is_approved ? '승인됨' : '대기중',
        s.marketing_consent ? '동의' : '미동의',
        consentDateStr
      ];
    });
    
    const csvContent = [headers.join(","), ...rows.map(r => r.join(","))].join("\n");
    const blob = new Blob([BOM + csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const filenamePrefix = filterMarketingOnly ? '코빌원_마케팅_동의자_명단' : '코빌원_전체_임직원_목록';
    link.download = `${filenamePrefix}_${new Date().toISOString().split("T")[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success(filterMarketingOnly ? "마케팅 동의자 명단이 다운로드되었습니다." : "임직원 데이터가 다운로드되었습니다.");
  };

  return (
    <div className="space-y-6">
      {/* 2. 회사 식별 코드 및 지점 개설 제어부 */}
      {isManagerOrAbove && (
        <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-5 shadow-sm">
          <p className="text-xs text-gray-500 dark:text-gray-400 mb-1.5 font-bold">회사 식별 코드 (직원 초대용)</p>
          <div className="flex items-center justify-between">
            <span className="text-2xl font-mono tracking-widest font-extrabold text-indigo-600 dark:text-indigo-400">
              {appUser?.company_code}
            </span>
            <div className="flex items-center gap-2">
              {isDirectorOrAbove && (
                <button
                  onClick={() => setShowBranchModal(true)}
                  className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 dark:bg-neutral-800 dark:hover:bg-neutral-750 text-indigo-600 dark:text-indigo-300 text-xs font-bold rounded-lg transition-colors border border-indigo-100 dark:border-neutral-700"
                >
                  지점 개설 및 관리
                </button>
              )}
              <button
                onClick={copyCompanyCode}
                className="p-2 bg-gray-50 hover:bg-gray-100 dark:bg-neutral-800 dark:hover:bg-neutral-750 rounded-lg border border-gray-250/10 transition-colors"
                title="초대코드 복사"
              >
                <Copy className="w-4 h-4 text-gray-500" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 3. 인사이동 발령 요청 알림판 */}
      {(isBranchManager || isDirectorOrAbove) && transfers.filter(tr => tr.status === "PENDING" && (isDirectorOrAbove || tr.to_branch === appUser?.branch || tr.from_branch === appUser?.branch)).length > 0 && (
        <div className="p-4 border border-blue-200 dark:border-blue-900/50 bg-blue-50/50 dark:bg-blue-900/10 rounded-xl space-y-3">
          <h3 className="text-sm font-extrabold text-blue-900 dark:text-blue-300 flex items-center gap-2">
            <UserCog className="w-4 h-4" /> 지점 발령 요청 대기함
          </h3>
          <div className="space-y-2">
            {transfers
              .filter(tr => tr.status === "PENDING" && (isDirectorOrAbove || tr.to_branch === appUser?.branch || tr.from_branch === appUser?.branch))
              .map(tr => {
                const isReceived = isDirectorOrAbove || tr.to_branch === appUser?.branch;
                return (
                  <div key={tr.id} className="flex items-center justify-between p-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg">
                    <div className="flex flex-col">
                      <span className="text-sm font-bold dark:text-white">
                        {tr.staff_name} <span className="text-neutral-500 text-xs font-normal">({tr.from_branch} → {tr.to_branch})</span>
                      </span>
                      <span className="text-[10px] text-gray-400">요청자: {tr.requested_by_name}</span>
                    </div>
                    {isReceived ? (
                      <div className="flex gap-1.5">
                        <button onClick={() => handleAcceptTransfer(tr)} className="px-3 py-1 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-md">승인</button>
                        <button onClick={() => handleRejectTransfer(tr)} className="px-3 py-1 text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 dark:bg-red-950/30 dark:hover:bg-red-950/50 rounded-md">반려</button>
                      </div>
                    ) : (
                      <span className="text-xs font-medium text-amber-600 bg-amber-50 dark:bg-amber-950/30 dark:text-amber-400 px-2 py-1 rounded">수락 대기중</span>
                    )}
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* 4. 임직원 관리 및 목록 */}
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b dark:border-neutral-800 pb-3">
          <div>
            <h3 className="font-extrabold text-gray-800 dark:text-gray-100 flex items-center gap-2">
              👥 임직원 권한 승인 및 관리
            </h3>
            <span className="text-xs text-gray-400">* 신규 승인 및 지점별 권한을 설정할 수 있습니다.</span>
          </div>
          {isDirectorOrAbove && (
            <button
              onClick={() => handleExportExcel(false)}
              className="px-3 py-1.5 bg-green-50 hover:bg-green-100 dark:bg-green-900/30 dark:hover:bg-green-900/50 text-green-700 dark:text-green-400 text-xs font-bold rounded-lg transition-colors border border-green-200 dark:border-green-800/50 flex items-center gap-1 shadow-sm"
            >
              📥 엑셀 다운로드
            </button>
          )}
        </div>

        {/* 권한 및 조직 관리 섹션 (탭으로 통합) */}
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
              직급별 권한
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
              부서별 권한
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
                MBO 평가기간 관리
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
            ) : (
              <MboPeriodManagementSection isDirectorOrAbove={isDirectorOrAbove} />
            )}
          </div>
        </div>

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
          setSarMember={setSarMember}
          setFeedbackMember={setFeedbackMember}
          companyBranches={companyBranches}
          canManageEmployeeId={appUser?.custom_permissions?.canManageEmployeeId === true}
        />
      </div>

      {/* 권한 상세 모달 */}
      <StaffEditModal
        selectedPermissionsUser={selectedPermissionsUser}
        setSelectedPermissionsUser={setSelectedPermissionsUser}
        customPermissions={customPermissions}
        setCustomPermissions={setCustomPermissions}
        permTab={permTab}
        setPermTab={setPermTab}
        isUpdatingPermissions={isUpdatingPermissions}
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
        onClose={() => { setShowTransferModal(null); }}
        staffUser={showTransferModal}
        companyBranches={companyBranches}
        isDirectorOrAbove={isDirectorOrAbove}
        onSubmit={handleRequestTransfer}
      />
    </div>
  );
}

