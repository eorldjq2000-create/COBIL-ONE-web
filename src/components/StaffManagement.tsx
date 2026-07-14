"use client";

import { useEffect, useState, useCallback } from "react";
import { doc, updateDoc, addDoc, collection, serverTimestamp, query, where, onSnapshot } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { useAuth, RankType, RankWeight, UserPermissions } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { Copy, Trash2, ShieldCheck, UserCog, Settings2, X, ChevronDown, ChevronUp, Building2, Bell, Package, FileCheck } from "lucide-react";
import { getPlanLimits } from "@/lib/planLimits";

export type WorkType = '근무자' | '퇴직자' | '프리랜서' | '알바';

interface StaffUser {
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

// 탭 타입
type PermTab = 'basic' | 'orders' | 'erp' | 'alerts';

export default function StaffManagement() {
  const { appUser, currentViewBranchId } = useAuth();
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [selectedPermissionsUser, setSelectedPermissionsUser] = useState<StaffUser | null>(null);
  const [customPermissions, setCustomPermissions] = useState<UserPermissions>({});
  const [birthDate, setBirthDate] = useState("");
  const [permTab, setPermTab] = useState<PermTab>('basic');
  const [isUpdatingPermissions, setIsUpdatingPermissions] = useState(false);
  const [companyBranches, setCompanyBranches] = useState<string[]>([]);
  const [branchCodes, setBranchCodes] = useState<Record<string, string>>({});
  const [showBranchModal, setShowBranchModal] = useState(false);
  const [newBranchName, setNewBranchName] = useState("");
  const [transfers, setTransfers] = useState<BranchTransfer[]>([]);
  const [showTransferModal, setShowTransferModal] = useState<StaffUser | null>(null);
  const [transferTargetBranch, setTransferTargetBranch] = useState("");
  // 지점 이름 수정 상태
  const [editingBranch, setEditingBranch] = useState<string | null>(null);
  const [editingBranchName, setEditingBranchName] = useState("");

  // 도움말 아코디언 상태
  const [expandedHelpCat, setExpandedHelpCat] = useState<string | null>(null);
  const [expandedHelpSubCat, setExpandedHelpSubCat] = useState<string | null>(null);
  // 지점별 섹션 펼침 상태 (기본값: 펼침)
  const [expandedBranchSections, setExpandedBranchSections] = useState<Record<string, boolean>>({});
  // 4분류 근무형태 섹션 펼침 상태
  const [expandedWorkTypeSections, setExpandedWorkTypeSections] = useState<Record<string, boolean>>({});

  // API helper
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

  // API 대신 실시간 구독을 사용하므로 fetchAll은 빈 더미 함수로 유지 (기존 호출부 호환성)
  const fetchAll = useCallback(async () => {}, []);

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
      const transfersData = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      transfersData.sort((a: any, b: any) => {
        const timeA = a.requested_at?.toMillis?.() || (a.requested_at?._seconds * 1000) || 0;
        const timeB = b.requested_at?.toMillis?.() || (b.requested_at?._seconds * 1000) || 0;
        return timeB - timeA;
      });
      setTransfers(transfersData as any);
    }, (err) => console.error("StaffManagement transfers load error:", err));

    // 3. 전체 직원 리스너
    const usersQuery = query(collection(db, "Users"), where("company_code", "==", companyCode));
    const unsubscribeUsers = onSnapshot(usersQuery, (snapshot) => {
      const staffData = snapshot.docs.map(doc => {
        const d = doc.data();
        return {
          uid: doc.id,
          user_name: d.user_name,
          email: d.email,
          role: d.role,
          rank: d.rank || (d.role === "master" ? "대표" : "사원"),
          branch: d.branch,
          is_approved: d.is_approved,
          joined_at: d.joined_at,
          custom_permissions: d.custom_permissions,
          work_type: d.work_type || "근무자"
        };
      }) as StaffUser[];
      staffData.sort((a, b) => (RankWeight[b.rank || "사원"] || 1) - (RankWeight[a.rank || "사원"] || 1));
      setStaff(staffData);
    }, (err) => console.error("StaffManagement staff load error:", err));

    return () => {
      unsubscribeHr();
      unsubscribeTransfers();
      unsubscribeUsers();
    };
  }, [appUser?.company_code]);

  const copyCompanyCode = () => {
    if (!appUser?.company_code) return;
    navigator.clipboard.writeText(appUser.company_code);
    toast.success("회사 코드가 복사되었습니다.");
  };

  const handleRevokeStaff = async (uid: string, name: string) => {
    if (!confirm(`'${name}' 직원의 접근 권한을 해제하시겠습니까?`)) return;
    try {
      await callApi("/api/companies/staff-update", { action: "revoke", targetUid: uid, payload: {} });
      toast.success("직원의 접근 권한이 해제되었습니다.");
      fetchAll();
    } catch (error: any) {
      toast.error(error.message || "권한 해제에 실패했습니다.");
    }
  };

  const handleApproveStaff = async (uid: string, name: string) => {
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/companies/approve-staff", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ targetUid: uid })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "승인 처리에 실패했습니다.");
      toast.success(`${name} 직원의 가입 승인이 완료되었습니다.`);
      fetchAll();
    } catch (error: any) {
      toast.error(error.message || "승인 처리에 실패했습니다.");
    }
  };

  const handleChangeRank = async (uid: string, name: string, newRank: RankType) => {
    try {
      await callApi("/api/companies/staff-update", { action: "changeRank", targetUid: uid, payload: { rank: newRank } });
      toast.success(`${name}님의 직급이 ${newRank}(으)로 변경되었습니다.`);
      fetchAll();
    } catch (error: any) {
      toast.error(error.message || "직급 변경에 실패했습니다.");
    }
  };

  const handleChangeBranch = async (uid: string, name: string, branch: string) => {
    try {
      await callApi("/api/companies/staff-update", { action: "changeBranch", targetUid: uid, payload: { branch } });
      toast.success(`${name}님의 소속 지점이 '${branch}'(으)로 설정되었습니다.`);
      fetchAll();
    } catch (error: any) {
      toast.error(error.message || "지점 설정에 실패했습니다.");
    }
  };

  const handleChangeWorkType = async (uid: string, name: string, workType: WorkType) => {
    try {
      await callApi("/api/companies/staff-update", { action: "changeWorkType", targetUid: uid, payload: { work_type: workType } });
      toast.success(`${name}님의 근무 형태가 '${workType}'(으)로 변경되었습니다.`);
      fetchAll();
    } catch (error: any) {
      toast.error(error.message || "근무 형태 변경에 실패했습니다.");
    }
  };

  const handleSavePermissions = async () => {
    if (!selectedPermissionsUser) return;
    setIsUpdatingPermissions(true);
    try {
      await callApi("/api/companies/staff-update", {
        action: "savePermissions",
        targetUid: selectedPermissionsUser.uid,
        payload: { custom_permissions: customPermissions, birth_date: birthDate }
      });
      toast.success(`${selectedPermissionsUser.user_name}님의 권한이 업데이트되었습니다.`);
      setSelectedPermissionsUser(null);
      fetchAll();
    } catch (error: any) {
      toast.error(error.message || "권한 업데이트에 실패했습니다.");
    } finally {
      setIsUpdatingPermissions(false);
    }
  };

  const handleAddBranch = async () => {
    if (!newBranchName.trim()) return;
    if (companyBranches.includes(newBranchName)) {
      toast.error("이미 존재하는 지점입니다.");
      return;
    }
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/companies/branches", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ action: "create", companyCode: appUser!.company_code, branchName: newBranchName })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setNewBranchName("");
      toast.success("지점이 추가되었습니다. (지점 식별 코드가 발급되었습니다)");
      await fetchAll(); // ← 상태 즉시 갱신
    } catch (error: any) {
      toast.error(error.message || "지점 추가에 실패했습니다.");
    }
  };

  const handleDeleteBranch = async (branch: string) => {
    if (!confirm(`'${branch}' 지점을 삭제하시겠습니까?`)) return;
    try {
      const token = await auth.currentUser?.getIdToken(false);
      const codeToDelete = branchCodes[branch];
      const res = await fetch("/api/companies/branches", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ action: "delete", companyCode: appUser!.company_code, branchName: branch, branchCodeToDelete: codeToDelete })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      toast.success(`'${branch}' 지점이 삭제되었습니다.`);
      await fetchAll();
    } catch (error: any) {
      toast.error(error.message || "지점 삭제에 실패했습니다.");
    }
  };

  const handleRenameBranch = async (oldName: string) => {
    const trimmed = editingBranchName.trim();
    if (!trimmed || trimmed === oldName) { setEditingBranch(null); return; }
    try {
      const token = await auth.currentUser?.getIdToken(false);
      const res = await fetch("/api/companies/branches", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ action: "rename", companyCode: appUser!.company_code, oldBranchName: oldName, newBranchName: trimmed })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      toast.success(`'${oldName}' → '${trimmed}' 이름이 변경되었습니다. (소속 직원 ${data.updatedStaff}명 자동 업데이트)`);
      setEditingBranch(null);
      await fetchAll();
    } catch (error: any) {
      toast.error(error.message || "이름 변경에 실패했습니다.");
    }
  };

  const handleRequestTransfer = async () => {
    if (!showTransferModal || !transferTargetBranch) return;
    const isDirectorOrAbove = RankWeight[appUser!.rank || "사원"] >= RankWeight["이사"] || appUser!.role === "master";

    if (transferTargetBranch === showTransferModal.branch) {
      toast.error("동일한 지점으로는 이동할 수 없습니다.");
      return;
    }

    if (isDirectorOrAbove) {
      if (!confirm(`'${showTransferModal.user_name}'님을 즉시 '${transferTargetBranch}'(으)로 이동시키겠습니까?\n(기존 상세 권한은 초기화됩니다)`)) return;
      try {
        await callApi("/api/companies/staff-update", {
          action: "immediateTransfer",
          targetUid: showTransferModal.uid,
          payload: { toBranch: transferTargetBranch }
        });
        toast.success("즉시 이동 및 권한 리셋이 완료되었습니다.");
        setShowTransferModal(null);
        setTransferTargetBranch("");
        fetchAll();
      } catch (error: any) {
        toast.error(error.message || "이동 처리에 실패했습니다.");
      }
      return;
    }

    try {
      await addDoc(collection(db, "Companies", appUser!.company_code, "BranchTransfers"), {
        staff_uid: showTransferModal.uid,
        staff_name: showTransferModal.user_name,
        from_branch: appUser!.branch || "",
        to_branch: transferTargetBranch,
        status: "PENDING",
        requested_at: serverTimestamp(),
        requested_by_name: appUser!.user_name
      });
      toast.success("이동 요청이 전송되었습니다.");
      setShowTransferModal(null);
      setTransferTargetBranch("");
      fetchAll();
    } catch (error) {
      toast.error("이동 요청에 실패했습니다.");
    }
  };

  const handleAcceptTransfer = async (transfer: BranchTransfer) => {
    if (!confirm(`'${transfer.staff_name}'님의 인사이동을 수락하시겠습니까?\n(수락 시 상세 권한이 기본값으로 리셋됩니다)`)) return;
    try {
      await callApi("/api/companies/staff-update", {
        action: "acceptTransfer",
        targetUid: transfer.staff_uid,
        payload: { transferId: transfer.id, toBranch: transfer.to_branch, staffUid: transfer.staff_uid }
      });
      toast.success("인사이동이 완료되었습니다.");
      fetchAll();
    } catch (error: any) {
      toast.error(error.message || "처리에 실패했습니다.");
    }
  };

  const handleRejectTransfer = async (transfer: BranchTransfer) => {
    if (!confirm(`요청을 거절하시겠습니까?`)) return;
    try {
      await callApi("/api/companies/staff-update", {
        action: "rejectTransfer",
        targetUid: transfer.staff_uid,
        payload: { transferId: transfer.id }
      });
      toast.success("요청이 거절되었습니다.");
      fetchAll();
    } catch (error: any) {
      toast.error(error.message || "처리에 실패했습니다.");
    }
  };

  if (!appUser) return null;

  const myRankWeight = RankWeight[appUser.rank || "사원"];
  const isManagerOrAbove = myRankWeight >= RankWeight["부장"];
  const isBranchManager = myRankWeight === RankWeight["지점장"];
  const isDirectorOrAbove = myRankWeight >= RankWeight["이사"] || appUser.role === "master";

  const visibleStaff = isDirectorOrAbove ? staff : staff.filter(s => s.branch === appUser.branch && appUser.branch);

  // 권한 토글 컴포넌트
  const PermToggle = ({ permKey, label, disabled = false, defaultOn = true }: { permKey: keyof UserPermissions, label: string, disabled?: boolean, defaultOn?: boolean }) => (
    <div className={`flex items-center justify-between p-3 rounded-xl ${disabled ? 'opacity-50' : 'bg-neutral-50 dark:bg-neutral-800/50'}`}>
      <span className={`text-sm font-medium ${disabled ? 'text-neutral-400' : 'text-neutral-700 dark:text-neutral-300'}`}>{label}</span>
      <label className="relative inline-flex items-center cursor-pointer" onClick={() => { if (disabled) toast.error('이 권한은 대표만 부여할 수 있습니다.'); }}>
        <input
          type="checkbox"
          className="sr-only peer"
          disabled={disabled}
          checked={customPermissions[permKey] ?? defaultOn}
          onChange={(e) => setCustomPermissions({ ...customPermissions, [permKey]: e.target.checked })}
        />
        <div className={`w-11 h-6 rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-blue-600 ${disabled ? 'bg-neutral-200 cursor-not-allowed' : 'bg-neutral-300 dark:bg-neutral-600'}`}></div>
      </label>
    </div>
  );

  const permTabs: { id: PermTab, label: string, icon: any }[] = [
    { id: 'basic', label: '기본', icon: UserCog },
    { id: 'orders', label: '발주', icon: Package },
    { id: 'erp', label: 'ERP', icon: FileCheck },
    { id: 'alerts', label: '알림', icon: Bell },
  ];

  return (
    <>
      <section className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-6 shadow-sm mb-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
        <div className="flex items-center gap-3 mb-6">
          <div className="p-2 bg-blue-100 dark:bg-blue-900/50 rounded-lg">
            <UserCog className="w-5 h-5 text-blue-600 dark:text-blue-400" />
          </div>
          <h2 className="text-xl font-bold text-neutral-900 dark:text-white">
            회사 및 직원 관리
          </h2>
        </div>

        {isManagerOrAbove && (
          <div className="mb-8">
            <div className="p-4 bg-neutral-50 dark:bg-black rounded-xl border border-neutral-200 dark:border-neutral-800 flex flex-col justify-between">
              <p className="text-sm text-neutral-500 dark:text-neutral-400 mb-2 font-medium">회사 식별 코드 (직원 초대용)</p>
              <div className="flex items-center justify-between">
                <span className="text-2xl font-mono tracking-widest font-bold text-neutral-900 dark:text-white">{appUser?.company_code}</span>
                <div className="flex items-center gap-2">
                  {isDirectorOrAbove && (
                    <button onClick={() => setShowBranchModal(true)} className="px-3 py-1.5 bg-neutral-200 dark:bg-neutral-800 hover:bg-neutral-300 dark:hover:bg-neutral-700 text-sm font-medium rounded-lg transition-colors">
                      지점 관리
                    </button>
                  )}
                  <button onClick={copyCompanyCode} className="p-2 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-lg transition-colors">
                    <Copy className="w-5 h-5 text-neutral-500" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 인사이동 요청 관리 패널 */}
        {(isBranchManager || isDirectorOrAbove) && transfers.filter(t => t.status === "PENDING" && (isDirectorOrAbove || t.to_branch === appUser.branch || t.from_branch === appUser.branch)).length > 0 && (
          <div className="mb-8 p-4 border border-blue-200 dark:border-blue-900/50 bg-blue-50/50 dark:bg-blue-900/10 rounded-xl">
            <h3 className="text-sm font-bold text-blue-900 dark:text-blue-300 mb-3 flex items-center gap-2">
              <UserCog className="w-4 h-4" /> 인사이동 요청 관리
            </h3>
            <div className="space-y-2">
              {transfers.filter(t => t.status === "PENDING" && (isDirectorOrAbove || t.to_branch === appUser.branch || t.from_branch === appUser.branch)).map(t => {
                const isReceived = isDirectorOrAbove || t.to_branch === appUser.branch;
                return (
                  <div key={t.id} className="flex items-center justify-between p-3 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-lg">
                    <div className="flex flex-col">
                      <span className="text-sm font-medium dark:text-white">
                        {t.staff_name} <span className="text-neutral-500 text-xs">({t.from_branch} → {t.to_branch})</span>
                      </span>
                      <span className="text-xs text-neutral-500">요청자: {t.requested_by_name}</span>
                    </div>
                    {isReceived ? (
                      <div className="flex gap-2">
                        <button onClick={() => handleAcceptTransfer(t)} className="px-3 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md">수락</button>
                        <button onClick={() => handleRejectTransfer(t)} className="px-3 py-1.5 text-xs font-medium text-red-600 bg-red-50 hover:bg-red-100 dark:bg-red-900/30 dark:hover:bg-red-900/50 rounded-md">거절</button>
                      </div>
                    ) : (
                      <span className="text-xs font-medium text-amber-600 bg-amber-50 dark:bg-amber-900/30 dark:text-amber-400 px-2 py-1 rounded">수락 대기중</span>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 직원 테이블 - 지점별 섹션 */}
        {(() => {
          // 지점 목록 계산: 이사/대표는 전체, 그 외는 본인 지점만
          const DEFAULT_BRANCH = '본사';
          let allBranchesInStaff: string[] = [];

          if (isDirectorOrAbove) {
            if (currentViewBranchId) {
              allBranchesInStaff = [currentViewBranchId === 'HQ' ? DEFAULT_BRANCH : currentViewBranchId];
            } else {
              allBranchesInStaff = Array.from(new Set(staff.map(u => u.branch || DEFAULT_BRANCH)));
              companyBranches.forEach(b => { if (!allBranchesInStaff.includes(b)) allBranchesInStaff.push(b); });
              if (!allBranchesInStaff.includes(DEFAULT_BRANCH)) allBranchesInStaff.unshift(DEFAULT_BRANCH);
            }
          } else {
            allBranchesInStaff = [appUser.branch || DEFAULT_BRANCH];
          }

          const tableHeader = (
            <thead className="bg-neutral-50 dark:bg-neutral-950 border-b border-neutral-200 dark:border-neutral-800">
              <tr>
                <th className="px-4 py-3 font-semibold text-neutral-600 dark:text-neutral-400">직원 이름</th>
                <th className="px-4 py-3 font-semibold text-neutral-600 dark:text-neutral-400">직급</th>
                <th className="px-4 py-3 font-semibold text-neutral-600 dark:text-neutral-400">지점</th>
                <th className="px-4 py-3 font-semibold text-neutral-600 dark:text-neutral-400">근무 형태</th>
                <th className="px-4 py-3 font-semibold text-neutral-600 dark:text-neutral-400">이메일</th>
                <th className="px-4 py-3 font-semibold text-neutral-600 dark:text-neutral-400">상태</th>
                <th className="px-4 py-3 font-semibold text-neutral-600 dark:text-neutral-400">가입 일자</th>
                <th className="px-4 py-3 font-semibold text-neutral-600 dark:text-neutral-400 text-right">관리</th>
              </tr>
            </thead>
          );

          const renderRow = (user: typeof staff[0]) => {
            const targetRankWeight = RankWeight[user.rank || "사원"];
            const isMe = user.uid === appUser.uid;
            const canEdit = !isMe && myRankWeight >= RankWeight["지점장"] && myRankWeight > targetRankWeight;
            const canDelete = !isMe && isDirectorOrAbove;
            const canApprove = !isMe && myRankWeight >= RankWeight["지점장"] && myRankWeight > targetRankWeight && user.is_approved === false;
            const canEditBranch = isDirectorOrAbove;

            return (
              <tr key={user.uid} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/50">
                <td className="px-4 py-3 font-medium text-neutral-900 dark:text-neutral-100 flex items-center">
                  <span>{user.user_name}</span>
                  {canEdit && (
                    <button 
                      onClick={async () => {
                        const newName = prompt("직원의 새로운 이름을 입력하세요:", user.user_name);
                        if (newName && newName.trim() && newName !== user.user_name) {
                          try {
                            await callApi("/api/companies/staff-update", {
                              action: "changeName",
                              targetUid: user.uid,
                              payload: { name: newName.trim() }
                            });
                            toast.success("이름이 변경되었습니다.");
                            fetchAll();
                          } catch (e: any) {
                            toast.error(e.message || "이름 변경 실패");
                          }
                        }
                      }} 
                      className="ml-2 text-xs text-gray-400 hover:text-indigo-600 transition"
                      title="이름 수정"
                    >
                      ✏️
                    </button>
                  )}
                </td>
                <td className="px-4 py-3">
                  <select value={user.rank || "사원"} onChange={(e) => handleChangeRank(user.uid, user.user_name, e.target.value as RankType)} disabled={!canEdit}
                    className="bg-transparent dark:bg-neutral-900 dark:text-white border border-neutral-300 dark:border-neutral-700 rounded px-2 py-1 text-sm focus:outline-none focus:border-blue-500 disabled:opacity-50 disabled:cursor-not-allowed">
                    {(Object.keys(RankWeight) as RankType[]).map(rank => (
                      <option key={rank} value={rank} disabled={RankWeight[rank] >= myRankWeight && rank !== user.rank} className="bg-white text-neutral-900 dark:bg-neutral-800 dark:text-white">{rank}</option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-3">
                  {canEditBranch ? (
                    <select value={user.branch || ""} onChange={(e) => handleChangeBranch(user.uid, user.user_name || "", e.target.value)}
                      className="bg-transparent dark:bg-neutral-900 dark:text-white border border-neutral-300 dark:border-neutral-700 rounded px-2 py-1 text-sm focus:outline-none focus:border-blue-500">
                      <option value="">(본사)</option>
                      {Array.from(new Set([...companyBranches, user.branch])).filter(Boolean).map(b => (
                        <option key={b as string} value={b as string}>{b}</option>
                      ))}
                    </select>
                  ) : (
                    <span className="text-neutral-700 dark:text-neutral-300">{user.branch || DEFAULT_BRANCH}</span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <select value={user.work_type || "근무자"} onChange={(e) => handleChangeWorkType(user.uid, user.user_name, e.target.value as WorkType)} disabled={!canEdit}
                    className="bg-transparent dark:bg-neutral-900 dark:text-white border border-neutral-300 dark:border-neutral-700 rounded px-2 py-1 text-sm focus:outline-none focus:border-blue-500 disabled:opacity-50 disabled:cursor-not-allowed">
                    {['근무자', '알바', '프리랜서', '퇴직자'].map(wt => (
                      <option key={wt} value={wt} className="bg-white text-neutral-900 dark:bg-neutral-800 dark:text-white">{wt}</option>
                    ))}
                  </select>
                </td>
                <td className="px-4 py-3 text-neutral-500">{user.email}</td>
                <td className="px-4 py-3">
                  {user.is_approved === false
                    ? <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400">승인 대기</span>
                    : <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400">승인 완료</span>
                  }
                </td>
                <td className="px-4 py-3 text-neutral-500">{user.joined_at?.toDate ? user.joined_at.toDate().toLocaleDateString() : "-"}</td>
                <td className="px-4 py-3 text-right">
                  {canApprove && (
                    <button onClick={() => handleApproveStaff(user.uid, user.user_name)} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors ml-2">
                      <ShieldCheck className="w-3.5 h-3.5" /> 승인
                    </button>
                  )}
                  {canDelete && (
                    <button onClick={() => handleRevokeStaff(user.uid, user.user_name)} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-600 bg-red-50 hover:bg-red-100 dark:text-red-400 dark:bg-red-900/20 dark:hover:bg-red-900/40 rounded-lg transition-colors ml-2">
                      <Trash2 className="w-3.5 h-3.5" /> 삭제
                    </button>
                  )}
                  <button onClick={() => {
                    const planLimits = getPlanLimits(appUser?.planType);
                    if (!planLimits.hasDetailedAccessControl) { toast.error("상세 권한 제어는 프로 플랜 이상에서 사용할 수 있습니다."); return; }
                    setSelectedPermissionsUser(user);
                    setBirthDate(user.birth_date || "");
                    setPermTab('basic');
                    setCustomPermissions(user.custom_permissions || {
                      canViewClients: true, canViewOrders: true, canApproveOrders: false,
                      canViewTransactions: true, canViewFinance: true, canViewSales: true,
                      canWriteSales: true, canViewProduction: true, canWriteProduction: true,
                      canWriteFinance: true, canViewHR: true, canViewApproval: true,
                      canViewAllPayroll: false, payrollAlertEnabled: true,
                      canManageWarehouse: false, canViewAllBranches: false,
                    });
                  }} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-600 bg-neutral-100 hover:bg-neutral-200 dark:text-neutral-300 dark:bg-neutral-800 dark:hover:bg-neutral-700 rounded-lg transition-colors ml-2">
                    <Settings2 className="w-3.5 h-3.5" /> 상세 권한
                  </button>
                  {canEdit && (
                    <button onClick={() => setShowTransferModal(user)} className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-indigo-600 bg-indigo-50 hover:bg-indigo-100 dark:text-indigo-400 dark:bg-indigo-900/20 dark:hover:bg-indigo-900/40 rounded-lg transition-colors ml-2">
                      <Building2 className="w-3.5 h-3.5" /> 이동
                    </button>
                  )}
                </td>
              </tr>
            );
          };

          return (
            <div className="space-y-3">
              {allBranchesInStaff.map(branch => {
                const branchStaff = staff.filter(u => (u.branch || DEFAULT_BRANCH) === branch);
                const isExpanded = expandedBranchSections[branch] !== false;
                const workTypes: WorkType[] = ['근무자', '알바', '프리랜서', '퇴직자'];

                return (
                  <div key={branch} className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
                    <button
                      onClick={() => setExpandedBranchSections(prev => ({ ...prev, [branch]: !prev[branch] }))}
                      className="w-full flex items-center justify-between p-4 bg-neutral-50 dark:bg-neutral-950 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <Building2 className="w-4 h-4 text-indigo-500" />
                        <span className="font-bold text-neutral-800 dark:text-neutral-100">{branch}</span>
                        <span className="px-2 py-0.5 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold rounded-full">{branchStaff.length}명</span>
                      </div>
                      {isExpanded ? <ChevronUp className="w-4 h-4 text-neutral-400" /> : <ChevronDown className="w-4 h-4 text-neutral-400" />}
                    </button>
                    {isExpanded && (
                      <div className="p-3 bg-white dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
                        {workTypes.map(wt => {
                          const wtStaff = branchStaff.filter(u => u.work_type === wt);
                          if (wtStaff.length === 0 && wt !== '근무자') return null; // 직원이 없으면 굳이 아코디언을 안보여주거나, 근무자는 기본으로 보여줌
                          
                          const sectionKey = `${branch}-${wt}`;
                          const isWtExpanded = expandedWorkTypeSections[sectionKey] !== false; // 기본 펼침

                          return (
                            <div key={wt} className="border border-neutral-100 dark:border-neutral-800 rounded-lg overflow-hidden">
                              <button
                                onClick={() => setExpandedWorkTypeSections(prev => ({ ...prev, [sectionKey]: !prev[sectionKey] }))}
                                className="w-full flex items-center justify-between p-3 bg-neutral-50/50 dark:bg-neutral-900/50 hover:bg-neutral-100 dark:hover:bg-neutral-800 transition-colors"
                              >
                                <div className="flex items-center gap-2">
                                  <span className="text-sm font-bold text-neutral-700 dark:text-neutral-200">{wt}</span>
                                  <span className="px-2 py-0.5 bg-neutral-200 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 text-xs font-semibold rounded-full">{wtStaff.length}명</span>
                                </div>
                                {isWtExpanded ? <ChevronUp className="w-4 h-4 text-neutral-400" /> : <ChevronDown className="w-4 h-4 text-neutral-400" />}
                              </button>
                              
                              {isWtExpanded && (
                                <div className="overflow-x-auto border-t border-neutral-100 dark:border-neutral-800">
                                  <table className="w-full text-left text-sm whitespace-nowrap">
                                    {tableHeader}
                                    <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                                      {wtStaff.length === 0
                                        ? <tr><td colSpan={7} className="px-4 py-6 text-center text-neutral-400">{wt} 직원이 없습니다.</td></tr>
                                        : wtStaff.map(user => renderRow(user))
                                      }
                                    </tbody>
                                  </table>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })()}
      </section>


      {/* 권한 및 도움말 아코디언 영역 */}
      <div className="mt-8 bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-6">
        <button
          onClick={() => setExpandedHelpCat(expandedHelpCat === 'help' ? null : 'help')}
          className="w-full flex items-center justify-between text-left focus:outline-none"
        >
          <h3 className="text-sm font-bold text-neutral-900 dark:text-white flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-indigo-500" /> [시스템 권한 및 직급별 상세 도움말]
          </h3>
          {expandedHelpCat === 'help' ? <ChevronUp className="w-5 h-5 text-neutral-400" /> : <ChevronDown className="w-5 h-5 text-neutral-400" />}
        </button>

        {expandedHelpCat === 'help' && (
          <div className="mt-6 space-y-3">
            {[
              {
                id: 'sys1', title: '(기본 권한)',
                content: (
                  <ul className="list-disc pl-5 space-y-1">
                    <li><strong className="text-neutral-700 dark:text-neutral-300">거래처 / 입출고 내역:</strong> 시스템의 기본이 되는 데이터 접근 권한입니다.</li>
                    <li><strong className="text-neutral-700 dark:text-neutral-300">발주 신청:</strong> 발주 신청함에 자신의 발주를 올릴 수 있습니다. 끄면 발주 신청함에 진입할 수 없습니다.</li>
                    <li><strong className="text-neutral-700 dark:text-neutral-300">발주 결재 (신규):</strong> 타인의 발주 결재함에 접근합니다. 별도로 꺼두면 신청만 가능하고 결재는 불가합니다.</li>
                  </ul>
                )
              },
              {
                id: 'sys2', title: '(ERP 프리미엄 권한)',
                content: (
                  <ul className="list-disc pl-5 space-y-1">
                    <li><strong className="text-neutral-700 dark:text-neutral-300">읽기 권한:</strong> 해당 모듈 메뉴에 진입하여 데이터를 조회할 수 있습니다.</li>
                    <li><strong className="text-neutral-700 dark:text-neutral-300">쓰기 권한 (신규):</strong> 읽기 권한과 별도로 데이터 등록/수정/삭제를 제어합니다. 읽기는 허용하되 수정은 금지하는 식으로 운영 가능합니다.</li>
                    <li><strong className="text-neutral-700 dark:text-neutral-300">다목적 전자결재:</strong> 모든 직원이 결재를 올리고 승인할 수 있는 메뉴입니다.</li>
                  </ul>
                )
              },
              {
                id: 'sys3', title: '(인사 & 급여 특별 권한)',
                content: (
                  <ul className="list-disc pl-5 space-y-1">
                    <li><strong className="text-neutral-700 dark:text-neutral-300">인사 & 급여 관리:</strong> 근태, 본인의 급여명세, 휴가 관리를 이용할 수 있습니다.</li>
                    <li><strong className="text-indigo-600 dark:text-indigo-400">전체 직원 급여 명세 열람:</strong> (대표 전용) 모든 직원 급여 명세를 열람·관리하는 최고 권한입니다.</li>
                    <li><strong className="text-neutral-700 dark:text-neutral-300">급여명세 알림 수신 (신규):</strong> 급여가 등록될 때 본인에게 알림을 받을지 설정합니다. 개인이 직접 설정 가능합니다.</li>
                  </ul>
                )
              },
              {
                id: 'rank1', title: '(직급별 권한 안내)',
                content: (
                  <ul className="space-y-3">
                    <li className="flex items-start gap-2"><div className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-1.5 shrink-0" /><div><strong className="text-neutral-900 dark:text-neutral-100">대표 (Master) / 이사</strong>: 전사 조회·관리 권한. 지점 생성/수정/삭제, 전 직원 이동·직급 변경·권한 설정 가능.</div></li>
                    <li className="flex items-start gap-2"><div className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-1.5 shrink-0" /><div><strong className="text-neutral-900 dark:text-neutral-100">지점장</strong>: 본인 지점 내 인원만 조회·관리. 하위 직급자 승인·직급 변경·권한 부여 가능. 타 지점 이동 시 요청 방식.</div></li>
                    <li className="flex items-start gap-2"><div className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-1.5 shrink-0" /><div><strong className="text-neutral-900 dark:text-neutral-100">사원 ~ 부장</strong>: 개인 권한에 따라 모듈 접근. 항상 본인 지점 데이터로 제한.</div></li>
                  </ul>
                )
              },
              {
                id: 'rank2', title: '(인사이동 및 권한 리셋 안내)',
                content: (
                  <p className="leading-relaxed">
                    - <b>지점장</b>: [이동] 버튼 → 타 지점장 [수락] 후 이동 완료.<br />
                    - <b>이사/대표</b>: [이동] 버튼 → 수락 대기 없이 즉시 이동 (프리패스).<br />
                    - <b>권한 초기화</b>: 이동 즉시 기존 상세 권한이 기본값으로 리셋됩니다.<br />
                    - <b>과거 데이터 유지</b>: 근태·급여 등 기존 데이터는 삭제되지 않습니다.
                  </p>
                )
              },
            ].map(({ id, title, content }) => (
              <div key={id} className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
                <button
                  onClick={() => setExpandedHelpSubCat(expandedHelpSubCat === id ? null : id)}
                  className="w-full px-4 py-3 bg-neutral-50 dark:bg-neutral-950 flex items-center justify-between text-left focus:outline-none"
                >
                  <h4 className={`font-semibold ${id === 'rank2' ? 'text-indigo-700 dark:text-indigo-400' : 'text-neutral-800 dark:text-neutral-200'}`}>{title}</h4>
                  {expandedHelpSubCat === id ? <ChevronUp className="w-4 h-4 text-neutral-400" /> : <ChevronDown className="w-4 h-4 text-neutral-400" />}
                </button>
                {expandedHelpSubCat === id && (
                  <div className="p-4 bg-white dark:bg-neutral-900 text-sm text-neutral-600 dark:text-neutral-400">
                    {content}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 권한 직급별 안내 하단 패널 - 접힘/펼침 */}
      <div className="mt-8 border border-blue-100 dark:border-blue-900/30 rounded-2xl overflow-hidden">
        <button
          onClick={() => setExpandedHelpCat(expandedHelpCat === 'rankguide' ? null : 'rankguide')}
          className="w-full flex items-center justify-between px-6 py-4 bg-blue-50 dark:bg-blue-900/10 hover:bg-blue-100 dark:hover:bg-blue-900/20 transition-colors text-left"
        >
          <h3 className="text-sm font-bold text-blue-900 dark:text-blue-300 flex items-center gap-2">
            <Settings2 className="w-4 h-4" />
            💡 직급별 권한 및 관리 범위 안내
          </h3>
          {expandedHelpCat === 'rankguide' ? <ChevronUp className="w-5 h-5 text-blue-400" /> : <ChevronDown className="w-5 h-5 text-blue-400" />}
        </button>
        {expandedHelpCat === 'rankguide' && (
          <div className="px-6 py-5 bg-blue-50 dark:bg-blue-900/10">
            <ul className="space-y-3 text-sm text-neutral-700 dark:text-neutral-300">
              <li className="flex items-start gap-2"><div className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-1.5 shrink-0" /><div><strong className="text-neutral-900 dark:text-neutral-100">대표 (Master) / 이사</strong>: 전사(모든 지점) 조회 및 관리 권한이 있습니다. 지점을 생성하거나 수정/삭제할 수 있으며, 전 직원의 지점 이동, 직급 변경, 권한 설정이 가능합니다.</div></li>
              <li className="flex items-start gap-2"><div className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-1.5 shrink-0" /><div><strong className="text-neutral-900 dark:text-neutral-100">지점장</strong>: 본인이 속한 지점 내의 인원만 조회하고 관리할 수 있습니다. 타 지점 이동 요청 방식.</div></li>
              <li className="flex items-start gap-2"><div className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-1.5 shrink-0" /><div><strong className="text-neutral-900 dark:text-neutral-100">사원 ~ 부장</strong>: 본인의 권한에 따라 각 모듈에 접근합니다. 조회 가능한 데이터는 항상 본인이 속한 지점으로 제한됩니다.</div></li>
              <li className="flex items-start gap-2 pt-4 border-t border-blue-200 dark:border-blue-800"><div className="w-1.5 h-1.5 rounded-full bg-indigo-500 mt-1.5 shrink-0" /><div><strong className="text-indigo-900 dark:text-indigo-300">창고(물류) 및 특수 권한 안내:</strong><p className="mt-1">- <b>본사 직원(전 지점 조회)</b>: 대표/이사가 아니더라도 '전 지점 데이터 조회 권한'을 주면 모든 지점을 볼 수 있습니다.<br />- <b>창고 관리</b>: 지점장, 부장(해당 지점 한정) 및 대표, 이사는 기본적으로 창고 개설/수정이 가능하며, 그 외 직원은 권한 부여 시 가능합니다.</p></div></li>
              <li className="flex items-start gap-2 pt-4 border-t border-blue-200 dark:border-blue-800"><div className="w-1.5 h-1.5 rounded-full bg-indigo-500 mt-1.5 shrink-0" /><div><strong className="text-indigo-900 dark:text-indigo-300">인사이동 및 권한 리셋 안내:</strong><p className="mt-1">- <b>지점장</b>: [이동] 버튼 → 타 지점장 수락 후 이동 완료.<br />- <b>이사/대표</b>: 즉시 이동 가능 (프리패스).<br />- <b>권한 초기화</b>: 이동 즉시 상세 권한이 기본값으로 리셋됩니다.<br />- <b>과거 데이터 유지</b>: 근태·급여 등 기존 데이터는 삭제되지 않습니다.</p></div></li>
            </ul>
          </div>
        )}
      </div>

      {/* ── 모달들 ── */}

      {/* 상세 권한 모달 (탭 방식) */}
      {selectedPermissionsUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl w-full max-w-lg shadow-xl flex flex-col max-h-[90vh]">
            {/* 헤더 */}
            <div className="flex items-center justify-between p-6 border-b border-neutral-200 dark:border-neutral-800">
              <h3 className="text-lg font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                <Settings2 className="w-5 h-5 text-blue-500" />
                {selectedPermissionsUser.user_name} 권한 설정
              </h3>
              <button onClick={() => setSelectedPermissionsUser(null)} className="p-1 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* 탭 */}
            <div className="flex border-b border-neutral-200 dark:border-neutral-800 px-6">
              {permTabs.map(tab => {
                const Icon = tab.icon;
                return (
                  <button
                    key={tab.id}
                    onClick={() => setPermTab(tab.id)}
                    className={`flex items-center gap-1.5 px-4 py-3 text-sm font-medium border-b-2 transition-colors ${permTab === tab.id
                      ? 'border-blue-600 text-blue-600 dark:text-blue-400 dark:border-blue-400'
                      : 'border-transparent text-neutral-500 hover:text-neutral-700 dark:hover:text-neutral-300'
                      }`}
                  >
                    <Icon className="w-4 h-4" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {/* 탭 콘텐츠 */}
            <div className="overflow-y-auto flex-1 p-6">
              {permTab === 'basic' && (
                <div className="space-y-3">
                  <p className="text-xs text-neutral-500 mb-4">시스템 기본 기능에 대한 접근 권한을 설정합니다.</p>
                  <PermToggle permKey="canViewClients" label="거래처 관리 접근 권한" />
                  <PermToggle permKey="canViewTransactions" label="입출고 내역 접근 권한" />
                  
                  <div className="mt-3 p-3 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl space-y-1">
                    <label className="text-xs text-neutral-500 font-bold">생년월일 (YYMMDD 혹은 YYYY-MM-DD)</label>
                    <input 
                      type="text" 
                      placeholder="예: 920512" 
                      value={birthDate} 
                      onChange={e => setBirthDate(e.target.value)} 
                      className="w-full mt-1 px-3 py-1.5 border border-neutral-300 dark:border-neutral-700 rounded-lg text-sm bg-transparent font-medium"
                    />
                  </div>
                  
                  <div className="mt-4 pt-4 border-t border-neutral-100 dark:border-neutral-800">
                    <p className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-2">본사 특수 권한</p>
                    <PermToggle 
                      permKey="canViewAllBranches" 
                      label="전 지점 데이터 통합 조회 (본사 직원용)" 
                      disabled={appUser?.role !== 'master' && appUser?.rank !== '대표' && appUser?.rank !== '이사' && appUser?.rank !== '지점장' && selectedPermissionsUser?.branch !== '본사'}
                    />
                  </div>
                </div>
              )}

              {permTab === 'orders' && (
                <div className="space-y-3">
                  <p className="text-xs text-neutral-500 mb-4">발주 시스템의 신청과 결재 권한을 분리하여 설정합니다.</p>
                  <PermToggle permKey="canViewOrders" label="발주 신청함 접근 (본인 발주 신청 가능)" />
                  <PermToggle permKey="canApproveOrders" label="발주 결재함 접근 (타인 발주 승인 가능)" defaultOn={false} />
                </div>
              )}

              {permTab === 'erp' && (
                <div className="space-y-4">
                  <p className="text-xs text-neutral-500 mb-4">ERP 각 모듈별 읽기/쓰기 권한을 세부 설정합니다.</p>

                  <div>
                    <p className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-2">스마트 회계 & 자금</p>
                    <div className="space-y-2 pl-2">
                      <PermToggle permKey="canViewFinance" label="조회 권한 (메뉴 접근)" />
                      <PermToggle permKey="canWriteFinance" label="수정 권한 (데이터 등록/수정/삭제)" />
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-2">영업 & 구매 사이클</p>
                    <div className="space-y-2 pl-2">
                      <PermToggle permKey="canViewSales" label="조회 권한" />
                      <PermToggle permKey="canWriteSales" label="수정 권한" />
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-2">생산 & 다단계 BOM</p>
                    <div className="space-y-2 pl-2">
                      <PermToggle permKey="canViewProduction" label="조회 권한" />
                      <PermToggle permKey="canWriteProduction" label="수정 권한" />
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-2">창고 / 물류</p>
                    <div className="space-y-2 pl-2">
                      <PermToggle permKey="canManageWarehouse" label="창고 개설/수정/삭제 권한" />
                    </div>
                  </div>
                  <div>
                    <p className="text-xs font-bold text-neutral-500 uppercase tracking-wider mb-2">기타 ERP</p>
                    <div className="space-y-2 pl-2">
                      <PermToggle permKey="canViewHR" label="인사 & 급여 관리 접근" />
                      <PermToggle permKey="canViewApproval" label="다목적 전자결재 접근" />
                      <PermToggle
                        permKey="canViewAllPayroll"
                        label="전체 직원 급여 명세 열람 (대표 전용)"
                        disabled={appUser?.role !== 'master' && appUser?.rank !== '대표'}
                        defaultOn={false}
                      />
                    </div>
                  </div>
                </div>
              )}

              {permTab === 'alerts' && (
                <div className="space-y-3">
                  <p className="text-xs text-neutral-500 mb-4">알림 수신 설정을 개인별로 관리합니다.</p>
                  <PermToggle permKey="payrollAlertEnabled" label="급여명세 등록 알림 수신" />
                  <div className="p-3 bg-blue-50 dark:bg-blue-900/20 rounded-xl">
                    <p className="text-xs text-blue-700 dark:text-blue-300">💡 급여명세 알림을 켜두면, 급여가 등록될 때 본인에게 알림이 발송됩니다. 직원 본인도 개인 설정에서 변경 가능합니다.</p>
                  </div>
                </div>
              )}
            </div>

            {/* 하단 버튼 */}
            <div className="p-6 border-t border-neutral-200 dark:border-neutral-800">
              <p className="text-xs text-neutral-500 mb-4">* 비활성화 시 해당 직원은 지정된 메뉴에 접근할 수 없습니다. (관리자 등급 이상은 영향 없을 수 있습니다.)</p>
              <div className="flex gap-3">
                <button onClick={() => setSelectedPermissionsUser(null)} className="flex-1 px-4 py-2 text-sm font-medium text-neutral-700 bg-neutral-100 hover:bg-neutral-200 dark:text-neutral-300 dark:bg-neutral-800 dark:hover:bg-neutral-700 rounded-xl transition-colors">취소</button>
                <button onClick={handleSavePermissions} disabled={isUpdatingPermissions} className="flex-1 px-4 py-2 text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors disabled:opacity-50">
                  {isUpdatingPermissions ? "저장 중..." : "저장하기"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 인사이동 요청 모달 */}
      {showTransferModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl w-full max-w-sm p-6 shadow-xl animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-bold dark:text-white">직원 인사이동 요청</h3>
              <button onClick={() => { setShowTransferModal(null); setTransferTargetBranch(""); }} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-sm text-neutral-600 dark:text-neutral-400 mb-4">
              <span className="font-bold text-neutral-900 dark:text-neutral-100">{showTransferModal.user_name}</span>님을 보낼 타 지점을 선택하세요.
            </p>
            <select
              value={transferTargetBranch}
              onChange={e => setTransferTargetBranch(e.target.value)}
              className="w-full mb-6 px-3 py-2 border border-neutral-300 dark:border-neutral-700 rounded-lg bg-transparent focus:outline-none focus:border-indigo-500"
            >
              <option value="">도착 지점 선택</option>
              {companyBranches.filter(b => b !== appUser.branch).map(b => <option key={b} value={b}>{b}</option>)}
            </select>
            <div className="flex gap-2 justify-end">
              <button onClick={() => { setShowTransferModal(null); setTransferTargetBranch(""); }} className="px-4 py-2 text-sm font-medium text-neutral-600 bg-neutral-100 hover:bg-neutral-200 dark:text-neutral-300 dark:bg-neutral-800 dark:hover:bg-neutral-700 rounded-lg">취소</button>
              <button onClick={handleRequestTransfer} disabled={!transferTargetBranch} className="px-4 py-2 text-sm font-medium text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg disabled:opacity-50 disabled:cursor-not-allowed">
                {isDirectorOrAbove ? "즉시 이동 (프리패스)" : "이동 요청 보내기"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 지점 관리 모달 */}
      {showBranchModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl w-full max-w-md p-6 shadow-xl animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-xl font-bold dark:text-white">지점 관리</h3>
              <button onClick={() => setShowBranchModal(false)} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200">
                <X className="w-6 h-6" />
              </button>
            </div>
            <div className="flex gap-2 mb-6">
              <input
                type="text"
                value={newBranchName}
                onChange={e => setNewBranchName(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && handleAddBranch()}
                placeholder="새 지점 이름 (예: 강남지점)"
                className="flex-1 px-3 py-2 border border-neutral-300 dark:border-neutral-700 rounded-lg bg-transparent focus:outline-none focus:border-blue-500"
              />
              <button onClick={handleAddBranch} className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium whitespace-nowrap">추가</button>
            </div>
            <ul className="space-y-2 max-h-60 overflow-y-auto">
              {companyBranches.length === 0 ? (
                <li className="text-center text-neutral-500 py-4">등록된 지점이 없습니다.</li>
              ) : (
                companyBranches.map(branch => (
                  <li key={branch} className="flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-800 rounded-lg gap-2">
                    <div className="flex flex-col flex-1 min-w-0">
                      {editingBranch === branch ? (
                        <div className="flex items-center gap-2">
                          <input
                            autoFocus
                            type="text"
                            value={editingBranchName}
                            onChange={e => setEditingBranchName(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Enter') handleRenameBranch(branch); if (e.key === 'Escape') setEditingBranch(null); }}
                            className="flex-1 px-2 py-1 border border-blue-400 dark:border-blue-500 rounded-md bg-white dark:bg-neutral-900 text-sm font-medium focus:outline-none"
                          />
                          <button onClick={() => handleRenameBranch(branch)} className="px-2 py-1 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-md">저장</button>
                          <button onClick={() => setEditingBranch(null)} className="px-2 py-1 text-xs font-medium text-neutral-600 bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-700 dark:text-neutral-300 rounded-md">취소</button>
                        </div>
                      ) : (
                        <span className="font-medium dark:text-white truncate">{branch}</span>
                      )}
                      {branchCodes[branch] && (
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-xs font-mono bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300 px-1.5 py-0.5 rounded">코드: {branchCodes[branch]}</span>
                          <button onClick={() => { navigator.clipboard.writeText(branchCodes[branch]); toast.success("지점 코드가 복사되었습니다."); }} className="text-neutral-400 hover:text-blue-600 transition-colors" title="코드 복사">
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                    {editingBranch !== branch && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => { setEditingBranch(branch); setEditingBranchName(branch); }}
                          className="p-1.5 text-neutral-400 hover:text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-900/30 rounded-md transition-colors"
                          title="이름 수정"
                        >
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15.232 5.232l3.536 3.536M9 13l6.586-6.586a2 2 0 012.828 2.828L11.828 15.828a2 2 0 01-1.415.586H9v-2a2 2 0 01.586-1.414z" /></svg>
                        </button>
                        <button onClick={() => handleDeleteBranch(branch)} className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-md">
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </li>
                ))
              )}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
