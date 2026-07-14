import { useState, useEffect, useCallback } from "react";
import { doc, updateDoc, addDoc, collection, serverTimestamp, query, where, onSnapshot } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { useAuth, RankType, UserPermissions } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { WorkType } from "@/components/StaffManagement";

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

export type PermTab = "basic" | "orders" | "erp" | "alerts";

export function useStaffManagement() {
  const { appUser } = useAuth();
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [selectedPermissionsUser, setSelectedPermissionsUser] = useState<StaffUser | null>(null);
  const [customPermissions, setCustomPermissions] = useState<UserPermissions>({});
  const [birthDate, setBirthDate] = useState("");
  const [permTab, setPermTab] = useState<PermTab>("basic");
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
    const token = await auth.currentUser?.getIdToken();
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
      body: JSON.stringify(body)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "오류가 발생했습니다.");
    return data;
  }, []);

  const loadAll = useCallback(async () => {}, []);

  useEffect(() => {
    if (!appUser?.company_code) return;
    const companyCode = appUser.company_code;

    // 1. HR Settings 리스너 (지점 목록 실시간 로드)
    const hrRef = doc(db, "Companies", companyCode, "Settings", "HR");
    const unsubscribeHr = onSnapshot(hrRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setCompanyBranches(data.branches || []);
        setBranchCodes(data.branch_codes || {});
      }
    }, (err) => console.error("StaffManagement HR settings load error:", err));

    // 2. 인사이동 요청 리스너
    const transfersRef = collection(db, "Companies", companyCode, "BranchTransfers");
    const unsubscribeTransfers = onSnapshot(transfersRef, (snapshot) => {
      const transfersData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as BranchTransfer[];
      transfersData.sort((a, b) => (b.requested_at?.toMillis?.() || 0) - (a.requested_at?.toMillis?.() || 0));
      setTransfers(transfersData);
    }, (err) => console.error("StaffManagement transfers load error:", err));

    // 3. 임직원 목록 리스너 (실시간 동기화)
    const usersQuery = query(collection(db, "Users"), where("company_code", "==", companyCode));
    const unsubscribeUsers = onSnapshot(usersQuery, (snapshot) => {
      const usersData = snapshot.docs.map(doc => ({ uid: doc.id, ...doc.data() })) as StaffUser[];
      // 권한 가중치 정렬 등
      setStaff(usersData);
    }, (err) => console.error("StaffManagement users load error:", err));

    return () => {
      unsubscribeHr();
      unsubscribeTransfers();
      unsubscribeUsers();
    };
  }, [appUser?.company_code]);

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
  };
}
