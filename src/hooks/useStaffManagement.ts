"use client";

import { useState, useEffect, useCallback } from "react";
import { doc, updateDoc, addDoc, collection, serverTimestamp, query, where, onSnapshot } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { useAuth, RankType, RankWeight, UserPermissions } from "@/contexts/AuthContext";
import { toast } from "sonner";
export type WorkType = '근무자' | '퇴직자' | '프리랜서' | '알바';
import { useApiClient } from "@/lib/apiClient";

export interface StaffUser {
  uid: string;
  user_name: string;
  email: string;
  role: string;
  rank?: RankType;
  branch?: string;
  is_approved?: boolean;
  joined_at?: any;
  custom_permissions?: UserPermissions;
  work_type?: WorkType;
  marketing_consent?: boolean;
  marketing_consent_date?: any;
  employee_id?: string;
}

interface BranchTransfer {
  id: string;
  staff_uid: string;
  staff_name: string;
  from_branch: string;
  to_branch: string;
  status: string;
  requested_at: any;
  requested_by_name: string;
}

export type PermTab = "modules" | "branches" | "write";

export function useStaffManagement() {
  const { appUser } = useAuth();
  const apiFetch = useApiClient();
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [selectedPermissionsUser, setSelectedPermissionsUser] = useState<StaffUser | null>(null);
  const [customPermissions, setCustomPermissions] = useState<UserPermissions>({});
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
  
  // Branch inline edit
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
    if (!appUser?.company_code) return;
    const company_code = appUser.company_code;

    // 1. HR Settings API 호출 (지점 목록 실시간 로드 및 보안 규칙 에러 우회)
    const loadBranchesFromApi = async () => {
      try {
        const res = await apiFetch("/api/companies/branches");
        if (res.ok) {
          const data = await res.json();
          setCompanyBranches(data.branches || []);
          setBranchCodes(data.branch_codes || {});
        }
      } catch (e) {
        console.error("StaffManagement branches load api error:", e);
      }
    };
    loadBranchesFromApi();

    // 2. 인사이동 요청 리스너
    const transfersRef = collection(db, "Companies", company_code, "BranchTransfers");
    const unsubscribeTransfers = onSnapshot(transfersRef, (snapshot) => {
      const transfersData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as BranchTransfer[];
      transfersData.sort((a, b) => (b.requested_at?.toMillis?.() || 0) - (a.requested_at?.toMillis?.() || 0));
      setTransfers(transfersData);
    }, (err) => console.error("StaffManagement transfers load error:", err));

    // 3. 임직원 목록 리스너 (실시간 동기화)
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
      // 직급 순 정렬
      usersData.sort((a, b) => (RankWeight[b.rank || "사원"] || 1) - (RankWeight[a.rank || "사원"] || 1));
      setStaff(usersData);
    }, (err) => console.error("StaffManagement users load error:", err));

    return () => {
      unsubscribeTransfers();
      unsubscribeUsers();
    };
  }, [appUser?.company_code]);

  // 회사 초대코드 복사
  const copyCompanyCode = () => {
    if (!appUser?.company_code) return;
    navigator.clipboard.writeText(appUser.company_code);
    toast.success("회사 코드가 클립보드에 복사되었습니다.");
  };

  // 직원 승인 수동 처리
  const handleApproveStaff = async (uid: string, name: string) => {
    try {
      const res = await apiFetch("/api/companies/approve-staff", {
        method: "POST",
        body: JSON.stringify({ targetUid: uid })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "승인 처리에 실패했습니다.");
      toast.success(`${name} 직원의 가입 승인이 완료되었습니다.`);
    } catch (error: any) {
      toast.error(error.message || "승인 처리에 실패했습니다.");
    }
  };

  // 직원 퇴사/권한 해제 처리
  const handleRevokeStaff = async (uid: string, name: string) => {
    if (!confirm(`'${name}' 직원의 접근 권한을 해제하시겠습니까?`)) return;
    try {
      await callApi("/api/companies/staff-update", { action: "revoke", targetUid: uid, payload: {} });
      toast.success("직원의 접근 권한이 해제되었습니다.");
    } catch (error: any) {
      toast.error(error.message || "권한 해제에 실패했습니다.");
    }
  };

  // 지점 등록/개설
  const handleAddBranch = async (branchName: string) => {
    if (!branchName.trim() || !appUser?.company_code) return;
    try {
      const res = await apiFetch("/api/companies/branches", {
        method: "POST",
        body: JSON.stringify({ action: "create", company_code: appUser.company_code, branchName })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      toast.success("새 지점이 추가되고 인증코드가 발급되었습니다.");
    } catch (error: any) {
      toast.error(error.message || "지점 추가 실패");
    }
  };

  // 지점명 수정
  const handleRenameBranch = async (oldName: string, newName: string) => {
    if (!newName.trim() || !appUser?.company_code) return;
    try {
      const res = await apiFetch("/api/companies/branches", {
        method: "POST",
        body: JSON.stringify({ action: "rename", company_code: appUser.company_code, oldBranchName: oldName, newBranchName: newName })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      toast.success(`'${oldName}' → '${newName}' 지점명이 성공적으로 변경되었습니다.`);
    } catch (error: any) {
      toast.error(error.message || "이름 변경 실패");
    }
  };

  // 지점 삭제
  const handleDeleteBranch = async (branch: string) => {
    if (!confirm(`'${branch}' 지점을 삭제하시겠습니까?`) || !appUser?.company_code) return;
    try {
      const codeToDelete = branchCodes[branch];
      const res = await apiFetch("/api/companies/branches", {
        method: "POST",
        body: JSON.stringify({ action: "delete", company_code: appUser.company_code, branchName: branch, branchCodeToDelete: codeToDelete })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      toast.success(`'${branch}' 지점이 삭제되었습니다.`);
    } catch (error: any) {
      toast.error(error.message || "지점 삭제 실패");
    }
  };

  // 인사이동 요청/처리 제출
  const handleRequestTransfer = async (targetBranch: string) => {
    if (!showTransferModal || !targetBranch || !appUser?.company_code) return;
    const isDirectorOrAbove = RankWeight[appUser.rank || "사원"] >= RankWeight["이사"] || appUser.role === "master";

    if (isDirectorOrAbove) {
      if (!confirm(`'${showTransferModal.user_name}'님을 즉시 '${targetBranch}'(으)로 발령하겠습니까?\n(기존 권한은 기본값으로 리셋됩니다)`)) return;
      try {
        await callApi("/api/companies/staff-update", {
          action: "immediateTransfer",
          targetUid: showTransferModal.uid,
          payload: { toBranch: targetBranch }
        });
        toast.success("지점 발령 및 권한 리셋 완료");
      } catch (error: any) {
        toast.error(error.message || "발령 실패");
      }
      return;
    }

    try {
      await addDoc(collection(db, "Companies", appUser.company_code, "BranchTransfers"), {
        staff_uid: showTransferModal.uid,
        staff_name: showTransferModal.user_name,
        from_branch: appUser.branch || "본사",
        to_branch: targetBranch,
        status: "PENDING",
        requested_at: serverTimestamp(),
        requested_by_name: appUser.user_name
      });
      toast.success("인사이동 이동 요청이 전송되었습니다.");
    } catch (error) {
      toast.error("이동 요청 전송 실패");
    }
  };

  // 인사이동 요청 수락
  const handleAcceptTransfer = async (transfer: BranchTransfer) => {
    if (!confirm(`'${transfer.staff_name}'님의 인사이동 발령을 승인(수락)하시겠습니까?`) || !appUser?.company_code) return;
    try {
      await callApi("/api/companies/staff-update", {
        action: "acceptTransfer",
        targetUid: transfer.staff_uid,
        payload: { transferId: transfer.id, toBranch: transfer.to_branch, staffUid: transfer.staff_uid }
      });
      toast.success("인사이동 발령 수락 완료");
    } catch (error: any) {
      toast.error(error.message || "처리에 실패했습니다.");
    }
  };

  // 인사이동 요청 반려/거절
  const handleRejectTransfer = async (transfer: BranchTransfer) => {
    if (!confirm("발령 요청을 거절하시겠습니까?") || !appUser?.company_code) return;
    try {
      await callApi("/api/companies/staff-update", {
        action: "rejectTransfer",
        targetUid: transfer.staff_uid,
        payload: { transferId: transfer.id }
      });
      toast.success("발령 요청이 반려되었습니다.");
    } catch (error: any) {
      toast.error(error.message || "처리에 실패했습니다.");
    }
  };

  const handleBranchChange = async (user: StaffUser, targetBranch: string) => {
    if (!confirm(`"${user.user_name}"님을 즉시 "${targetBranch}"(으)로 발령하겠습니까?\n(기존 권한은 기본값으로 리셋됩니다)`)) return;
    try {
      await callApi("/api/companies/staff-update", {
        action: "immediateTransfer",
        targetUid: user.uid,
        payload: { toBranch: targetBranch }
      });
      toast.success(`"${user.user_name}"님의 소속 지점이 [${targetBranch}]로 변경되었습니다.`);
    } catch (e: any) {
      console.error(e);
      toast.error(e.message || "지점 변경 실패");
    }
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

  const handleToggleApprove = async (user: StaffUser) => {
    try {
      await callApi("/api/hr/staff", {
        targetUid: user.uid,
        updates: { is_approved: !user.is_approved }
      });
      toast.success(user.is_approved ? "승인 취소 처리 완료" : "직원 승인 완료");
    } catch (e) {
      console.error(e);
      toast.error("상태 변경 실패");
    }
  };

  const handleWorkTypeChange = async (user: StaffUser, type: WorkType) => {
    try {
      await callApi("/api/hr/staff", {
        targetUid: user.uid,
        updates: { work_type: type }
      });
      toast.success(`"${user.user_name}"님의 근무형태가 [${type}]로 수정되었습니다.`);
    } catch (e) {
      console.error(e);
      toast.error("근무형태 변경 실패");
    }
  };

  const handleRankChange = async (user: StaffUser, rank: string) => {
    const myRankWeight = RankWeight[appUser?.rank || "사원"];
    const isMasterUser = appUser?.role === 'master';
    if (!isMasterUser && myRankWeight <= (RankWeight[rank as RankType] || 1)) {
      toast.error("본인과 같거나 높은 직급으로는 승급 변경 권한이 없습니다.");
      return;
    }
    try {
      await callApi("/api/hr/staff", {
        targetUid: user.uid,
        updates: { rank }
      });
      toast.success(`"${user.user_name}"님의 직급이 [${rank}]로 수정되었습니다.`);
    } catch (e) {
      console.error(e);
      toast.error("직급 변경 실패");
    }
  };

  const handleEmployeeIdChange = async (user: StaffUser, employee_id: string) => {
    try {
      await callApi("/api/hr/staff", {
        targetUid: user.uid,
        updates: { employee_id }
      });
      toast.success(`"${user.user_name}"님의 사번이 저장되었습니다.`);
    } catch (e: any) {
      console.error(e);
      toast.error(e.message || "사번 변경 실패");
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
  };
}
