"use client";

import { useState, useEffect, useCallback } from "react";
import { collection, query, where, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth, RankWeight, UserPermissions } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { useApiClient } from "@/lib/apiClient";
import { logPiiView } from "@/lib/audit/accessBeacon";
import { StaffUser, BranchTransfer, PermTab, WorkType } from "./staff-management/types";
import { addBranchAction, renameBranchAction, deleteBranchAction, fetchBranchCodes } from "./staff-management/branchActions";
import { requestTransferAction, acceptTransferAction, rejectTransferAction, changeBranchImmediateAction } from "./staff-management/transferActions";
import { approveStaffAction, revokeStaffAction, toggleApproveAction, changeWorkTypeAction, changeRankAction, changeEmployeeIdAction } from "./staff-management/staffActions";

export type { WorkType, StaffUser, PermTab };

export function useStaffManagement() {
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [selectedPermissionsUser, setSelectedPermissionsUser] = useState<StaffUser | null>(null);
  const [customPermissions, setCustomPermissions] = useState<UserPermissions>({});

  useEffect(() => {
    setCustomPermissions({ ...(selectedPermissionsUser?.custom_permissions ?? {}) });
  }, [selectedPermissionsUser]);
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

  const callApi = useCallback(async (url: string, body: object) => {
    const res = await apiFetch(url, {
      method: "POST",
      body: JSON.stringify(body)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "오류가 발생했습니다.");
    return data;
  }, [apiFetch]);

  const loadAll = useCallback(async () => {}, []);

  useEffect(() => {
    if (!appUser?.company_code || !db) return;
    const company_code = appUser.company_code;

    const loadBranchesFromApi = async () => {
      try {
        const res = await apiFetch("/api/companies/branches");
        if (res.ok) {
          const data = await res.json();
          setCompanyBranches(data.branches || []);
        }
        if (appUser.role === "master") {
          setBranchCodes(await fetchBranchCodes(apiFetch));
        } else {
          setBranchCodes({});
        }
      } catch (e) {
        console.error("StaffManagement branches load api error:", e);
      }
    };
    loadBranchesFromApi();

    const transfersRef = collection(db, "Companies", company_code, "BranchTransfers");
    const unsubscribeTransfers = onSnapshot(transfersRef, (snapshot) => {
      const transfersData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as BranchTransfer[];
      transfersData.sort((a, b) => (b.requested_at?.toMillis?.() || 0) - (a.requested_at?.toMillis?.() || 0));
      setTransfers(transfersData);
    }, (err) => console.error("StaffManagement transfers load error:", err));

    const usersQuery = query(collection(db, "Users"), where("company_code", "==", company_code));
    const unsubscribeUsers = onSnapshot(usersQuery, (snapshot) => {
      const usersData = snapshot.docs.map(doc => {
        const d = doc.data();
        return {
          uid: doc.id,
          user_name: d.user_name,
          email: d.email,
          role: d.role,
          rank: d.role === "master" ? "대표" : (d.rank || "사원"),
          branch: d.branch,
          is_approved: d.is_approved,
          joined_at: d.joined_at,
          custom_permissions: d.custom_permissions,
          work_type: d.work_type || "근무자",
          marketing_consent: d.marketing_consent || false,
          marketing_consent_date: d.marketing_consent_date || null,
          employee_id: d.employee_id || ""
        };
      }) as StaffUser[];
      usersData.sort((a, b) => (RankWeight[b.rank || "사원"] || 1) - (RankWeight[a.rank || "사원"] || 1));
      setStaff(usersData);
      void logPiiView('hr.staff', { ids: usersData.map(u => u.uid).slice(0, 50) });
    }, (err) => console.error("StaffManagement users load error:", err));

    return () => {
      unsubscribeTransfers();
      unsubscribeUsers();
    };
  }, [appUser?.company_code, apiFetch]);

  const copyCompanyCode = () => {
    if (!appUser?.company_code) return;
    navigator.clipboard.writeText(appUser.company_code);
    toast.success("회사 코드가 클립보드에 복사되었습니다.");
  };

  const handleSavePermissions = async () => {
    if (!selectedPermissionsUser || !appUser?.company_code) return;
    setIsUpdatingPermissions(true);
    try {
      await callApi("/api/hr/staff", {
        targetUid: selectedPermissionsUser.uid,
        updates: { custom_permissions: customPermissions }
      });
      toast.success("권한 변경 사항이 저장되었습니다.");
      setSelectedPermissionsUser(null);
    } catch (e) {
      console.error(e);
      toast.error("저장 실패");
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
    loadAll,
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
    handleWorkTypeChange: (user: StaffUser, type: WorkType) => changeWorkTypeAction(callApi, user, type),
    handleRankChange: (user: StaffUser, rank: string) => changeRankAction(callApi, user, rank, appUser),
    handleEmployeeIdChange: (user: StaffUser, id: string) => changeEmployeeIdAction(callApi, user, id)
  };
}
