"use client";

import { useState, useEffect, useCallback } from "react";
import { useAuth, RankWeight, UserPermissions } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { useApiClient } from "@/lib/apiClient";
import { v2Fetch } from "@/lib/v2/client";
import { logPiiView } from "@/lib/audit/accessBeacon";
import { StaffUser, BranchTransfer, PermTab, WorkType } from "./staff-management/types";
import { addBranchAction, renameBranchAction, deleteBranchAction, fetchBranchCodes } from "./staff-management/branchActions";
import { requestTransferAction, acceptTransferAction, rejectTransferAction, changeBranchImmediateAction } from "./staff-management/transferActions";
import { approveStaffAction, revokeStaffAction, toggleApproveAction, changeWorkTypeAction, changeRankAction, changeEmployeeIdAction } from "./staff-management/staffActions";
import { useMemberPermissionsLoader, saveMemberPermissions, saveLegacyCustomPermissions, permissionSaveErrorMessage } from "./staff-management/memberPermissionsApi";

export type { WorkType, StaffUser, PermTab };

export function useStaffManagement() {
  const { appUser, me } = useAuth();
  const apiFetch = useApiClient();
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [selectedPermissionsUser, setSelectedPermissionsUser] = useState<StaffUser | null>(null);
  const [customPermissions, setCustomPermissions] = useState<UserPermissions>({});

  const permissionsLoadState = useMemberPermissionsLoader(selectedPermissionsUser, (me?.currentCompanyId ?? appUser?.company_id) ?? undefined, setCustomPermissions);
  const [birthDate, setBirthDate] = useState("");
  const [permTab, setPermTab] = useState<PermTab>("modules");
  const [isUpdatingPermissions, setIsUpdatingPermissions] = useState(false);
  const [companyBranches, setCompanyBranches] = useState<string[]>([]);
  const [branchCodes, setBranchCodes] = useState<Record<string, string>>({});
  const [showBranchModal, setShowBranchModal] = useState(false);
  const [newBranchName, setNewBranchName] = useState("");
  const [transfers, setTransfers] = useState<BranchTransfer[]>([]);
  const [showTransferModal, setShowTransferModal] = useState<StaffUser | null>(null);
  const [transferTargetBranch, setTransferTargetBranch] = useState("");
  const [editingBranch, setEditingBranch] = useState<string | null>(null);
  const [editingBranchName, setEditingBranchName] = useState("");

  const [expandedHelpCat, setExpandedHelpCat] = useState<string | null>(null);
  const [expandedHelpSubCat, setExpandedHelpSubCat] = useState<string | null>(null);
  const [expandedBranchSections, setExpandedBranchSections] = useState<Record<string, boolean>>({});
  const [expandedWorkTypeSections, setExpandedWorkTypeSections] = useState<Record<string, boolean>>({});

  const callApi = useCallback(async (url: string, bodyOrOptions: any) => {
    let method = "POST";
    let body = bodyOrOptions;
    if (bodyOrOptions && typeof bodyOrOptions === "object" && ("method" in bodyOrOptions || "body" in bodyOrOptions)) {
      method = bodyOrOptions.method || "POST";
      body = bodyOrOptions.body;
    }
    const res = await apiFetch(url, { method, body: body !== undefined ? JSON.stringify(body) : undefined });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "오류가 발생했습니다.");
    return data;
  }, [apiFetch]);

  const loadBranches = useCallback(async () => {
    try {
      const companyId = (me?.currentCompanyId ?? appUser?.company_id) ?? undefined;
      const res = await apiFetch("/api/v2/me", { headers: companyId ? { "x-company-id": companyId } : undefined });
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data.profile?.branches) ? data.profile.branches.map((b: any) => b.name) : [];
        setCompanyBranches(list);
      } else {
        setCompanyBranches([]);
      }
      if (appUser?.role === "master") setBranchCodes(await fetchBranchCodes(apiFetch));
      else setBranchCodes({});
    } catch (e) {
      console.error("StaffManagement branches load api error:", e);
    }
  }, [apiFetch, appUser?.role, me?.currentCompanyId, appUser?.company_id]);

  const loadEmployees = useCallback(async () => {
    try {
      const companyId = (me?.currentCompanyId ?? appUser?.company_id) ?? undefined;
      const data = await v2Fetch<{ rows: any[] }>("/api/v2/r/employees?limit=200", { companyId });
      const usersData = (data.rows || []).map((d: any) => ({
        uid: d.id,
        user_name: d.name || d.user_name || "",
        email: d.email || "",
        role: d.role || (d.member_id ? "staff" : "user"),
        rank: d.role === "master" ? "대표" : (d.rank || "사원"),
        branch: d.branch || "",
        is_approved: d.status === "ACTIVE" || d.is_approved === true,
        joined_at: d.hired_on || d.joined_at,
        custom_permissions: d.custom_permissions || {},
        work_type: d.work_type || "근무자",
        marketing_consent: d.marketing_consent || false,
        marketing_consent_date: d.marketing_consent_date || null,
        employee_id: d.employee_no || d.employee_id || "",
        member_id: d.member_id ?? null,
        row_version: d.row_version,
      })) as StaffUser[];
      usersData.sort((a, b) => (RankWeight[b.rank || "사원"] || 1) - (RankWeight[a.rank || "사원"] || 1));
      setStaff(usersData);
      void logPiiView("hr.staff", { ids: usersData.map(u => u.uid).slice(0, 50) });
    } catch (err) {
      console.error("StaffManagement users load error:", err);
    }
  }, [me?.currentCompanyId, appUser?.company_id]);

  useEffect(() => {
    if (!appUser?.company_code) return;
    loadBranches();
    loadEmployees();
  }, [appUser?.company_code, loadBranches, loadEmployees]);

  const copyCompanyCode = () => {
    if (!appUser?.company_code) return;
    navigator.clipboard.writeText(appUser.company_code);
    toast.success("회사 코드가 클립보드에 복사되었습니다.");
  };

  const handleSavePermissions = async () => {
    if (!selectedPermissionsUser || !appUser?.company_code) return;
    if (selectedPermissionsUser.member_id && permissionsLoadState !== "ready") {
      toast.error("현재 권한을 다 불러온 뒤에 저장할 수 있습니다");
      return;
    }
    setIsUpdatingPermissions(true);
    try {
      if (selectedPermissionsUser.member_id) await saveMemberPermissions(selectedPermissionsUser.member_id, (me?.currentCompanyId ?? appUser?.company_id) ?? undefined, customPermissions as Record<string, unknown>);
      else await saveLegacyCustomPermissions(apiFetch, callApi, selectedPermissionsUser, customPermissions);
      toast.success("권한 변경 사항이 저장되었습니다.");
      setSelectedPermissionsUser(null);
      await loadEmployees();
    } catch (e) {
      console.error(e);
      toast.error(permissionSaveErrorMessage(e));
    } finally {
      setIsUpdatingPermissions(false);
    }
  };

  return {
    staff,
    selectedPermissionsUser,
    setSelectedPermissionsUser,
    customPermissions,
    setCustomPermissions,
    birthDate,
    setBirthDate,
    permTab,
    setPermTab,
    isUpdatingPermissions,
    permissionsLoadState,
    setIsUpdatingPermissions,
    companyBranches,
    setCompanyBranches,
    branchCodes,
    showBranchModal,
    setShowBranchModal,
    newBranchName,
    setNewBranchName,
    transfers,
    showTransferModal,
    setShowTransferModal,
    transferTargetBranch,
    setTransferTargetBranch,
    editingBranch,
    setEditingBranch,
    editingBranchName,
    setEditingBranchName,
    expandedHelpCat,
    setExpandedHelpCat,
    expandedHelpSubCat,
    setExpandedHelpSubCat,
    expandedBranchSections,
    setExpandedBranchSections,
    expandedWorkTypeSections,
    setExpandedWorkTypeSections,
    callApi,
    loadAll: loadEmployees,
    copyCompanyCode,
    handleApproveStaff: (uid: string, name: string) => approveStaffAction(apiFetch, uid, name),
    handleRevokeStaff: (uid: string, name: string) => revokeStaffAction(callApi, uid, name),
    handleAddBranch: (name: string) => addBranchAction(apiFetch, appUser?.company_code ?? undefined, name),
    handleRenameBranch: (oldName: string, newName: string) => renameBranchAction(apiFetch, appUser?.company_code ?? undefined, oldName, newName),
    handleDeleteBranch: (branch: string) => deleteBranchAction(apiFetch, appUser?.company_code ?? undefined, branch),
    handleRequestTransfer: (target: string) => requestTransferAction(showTransferModal, target, appUser, callApi),
    handleAcceptTransfer: (tr: BranchTransfer) => acceptTransferAction(tr, appUser?.company_code ?? undefined, callApi),
    handleRejectTransfer: (tr: BranchTransfer) => rejectTransferAction(tr, appUser?.company_code ?? undefined, callApi),
    handleBranchChange: (user: StaffUser, target: string) => changeBranchImmediateAction(user, target, callApi),
    handleSavePermissions,
    handleToggleApprove: (user: StaffUser) => toggleApproveAction(callApi, user),
    handleWorkTypeChange: (user: StaffUser, type: WorkType) => changeWorkTypeAction(callApi, user, type, (me?.currentCompanyId ?? appUser?.company_id) ?? undefined),
    handleRankChange: (user: StaffUser, rank: string) => changeRankAction(callApi, user, rank, appUser, (me?.currentCompanyId ?? appUser?.company_id) ?? undefined),
    handleEmployeeIdChange: (user: StaffUser, id: string) => changeEmployeeIdAction(callApi, user, id)
  };
}
