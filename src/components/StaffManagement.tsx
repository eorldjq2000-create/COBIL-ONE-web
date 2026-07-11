"use client";

import { useEffect, useState } from "react";
import { collection, query, where, onSnapshot, doc, updateDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { useAuth, RankType, RankWeight, UserPermissions } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { Users, Copy, Trash2, ShieldCheck, UserCog, Lock, Settings2, X } from "lucide-react";
import { getPlanLimits } from "@/lib/planLimits";

interface StaffUser {
  uid: string;
  user_name: string;
  email: string;
  role: string;
  rank?: RankType;
  joined_at: any;
  custom_permissions?: UserPermissions;
  is_approved?: boolean;
  branch?: string;
}

interface BranchTransfer {
  id: string;
  staff_uid: string;
  staff_name: string;
  from_branch: string;
  to_branch: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  requested_at: any;
  requested_by_name: string;
}

export default function StaffManagement() {
  const { appUser } = useAuth();
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [selectedPermissionsUser, setSelectedPermissionsUser] = useState<StaffUser | null>(null);
  const [customPermissions, setCustomPermissions] = useState<UserPermissions>({});
  const [isUpdatingPermissions, setIsUpdatingPermissions] = useState(false);
  const [companyBranches, setCompanyBranches] = useState<string[]>([]);
  const [branchCodes, setBranchCodes] = useState<Record<string, string>>({});
  const [showBranchModal, setShowBranchModal] = useState(false);
  const [newBranchName, setNewBranchName] = useState("");
  const [transfers, setTransfers] = useState<BranchTransfer[]>([]);
  const [showTransferModal, setShowTransferModal] = useState<StaffUser | null>(null);
  const [transferTargetBranch, setTransferTargetBranch] = useState("");

  // 도움말 아코디언 상태
  const [expandedHelpCat, setExpandedHelpCat] = useState<string | null>(null);
  const [expandedHelpSubCat, setExpandedHelpSubCat] = useState<string | null>(null);

  useEffect(() => {
    if (!db || !appUser?.company_code) return;

    // Fetch ALL staff in the company
    const staffQuery = query(
      collection(db, "Users"),
      where("company_code", "==", appUser.company_code)
    );

    const unsubscribeStaff = onSnapshot(staffQuery, (snapshot) => {
      const data = snapshot.docs.map(doc => {
        const d = doc.data();
        return { 
          uid: doc.id, 
          ...d,
          rank: d.rank || (d.role === "master" ? "대표" : "사원")
        };
      }) as StaffUser[];
      
      // Sort by rank weight descending
      data.sort((a, b) => (RankWeight[b.rank || "사원"] || 1) - (RankWeight[a.rank || "사원"] || 1));
      
      setStaff(data);
    });

    return () => {
      unsubscribeStaff();
    };
  }, [appUser]);

  useEffect(() => {
    if (!db || !appUser?.company_code) return;
    const unsubscribeBranches = onSnapshot(doc(db, "Companies", appUser.company_code, "Settings", "HR"), (docSnap) => {
      if (docSnap.exists()) {
        setCompanyBranches(docSnap.data().branches || []);
        setBranchCodes(docSnap.data().branch_codes || {});
      }
    });
    return () => unsubscribeBranches();
  }, [appUser]);

  useEffect(() => {
    if (!db || !appUser?.company_code) return;
    const transfersQuery = query(collection(db, "Companies", appUser.company_code, "BranchTransfers"));
    const unsubscribeTransfers = onSnapshot(transfersQuery, (snapshot) => {
      const data = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as BranchTransfer[];
      data.sort((a, b) => (b.requested_at?.toMillis?.() || 0) - (a.requested_at?.toMillis?.() || 0));
      setTransfers(data);
    });
    return () => unsubscribeTransfers();
  }, [appUser]);

  const copyCompanyCode = () => {
    if (!appUser?.company_code) return;
    navigator.clipboard.writeText(appUser.company_code);
    toast.success("회사 코드가 복사되었습니다.");
  };

  const handleRevokeStaff = async (uid: string, name: string) => {
    if (uid === appUser?.uid) {
      toast.error("본인의 계정은 삭제할 수 없습니다.");
      return;
    }
    if (!confirm(`${name} 직원의 접근 권한을 영구적으로 박탈하시겠습니까?`)) return;
    
    try {
      await updateDoc(doc(db, "Users", uid), {
        company_code: null,
        company_name: null,
        role: "user",
        planType: "PERSONAL",
        permission_level: 0,
        rank: "사원"
      });
      toast.success("직원의 접근 권한이 해제되었습니다.");
    } catch (error) {
      console.error("Revoke error:", error);
      toast.error("권한 해제에 실패했습니다.");
    }
  };

  const handleApproveStaff = async (uid: string, name: string) => {
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        toast.error("인증 토큰을 불러오지 못했습니다.");
        return;
      }

      const res = await fetch("/api/companies/approve-staff", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ targetUid: uid })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "승인 처리에 실패했습니다.");
      }

      toast.success(`${name} 직원의 가입 승인이 완료되었습니다.`);
    } catch (error: any) {
      console.error("Approve error:", error);
      toast.error(error.message || "승인 처리에 실패했습니다.");
    }
  };

  const handleChangeRank = async (uid: string, name: string, newRank: RankType) => {
    try {
      await updateDoc(doc(db, "Users", uid), {
        rank: newRank,
        permission_level: RankWeight[newRank]
      });
      toast.success(`${name}님의 직급이 ${newRank}(으)로 변경되었습니다.`);
    } catch (error) {
      console.error("Rank update error:", error);
      toast.error("직급 변경에 실패했습니다.");
    }
  };

  const handleChangeBranch = async (uid: string, name: string, branch: string) => {
    try {
      await updateDoc(doc(db, "Users", uid), { branch });
      toast.success(`${name}님의 소속 지점이 '${branch}'(으)로 설정되었습니다.`);
    } catch (error) {
      console.error("Branch update error:", error);
      toast.error("지점 설정에 실패했습니다.");
    }
  };

  const handleSavePermissions = async () => {
    if (!selectedPermissionsUser) return;
    setIsUpdatingPermissions(true);
    try {
      await updateDoc(doc(db, "Users", selectedPermissionsUser.uid), {
        custom_permissions: customPermissions
      });
      toast.success(`${selectedPermissionsUser.user_name}님의 권한이 업데이트되었습니다.`);
      setSelectedPermissionsUser(null);
    } catch (error) {
      console.error("Permission update error:", error);
      toast.error("권한 업데이트에 실패했습니다.");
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
        headers: { 
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          action: "create",
          companyCode: appUser!.company_code,
          branchName: newBranchName
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      setNewBranchName("");
      toast.success("지점이 추가되었습니다. (지점 식별 코드가 발급되었습니다)");
    } catch (error: any) {
      console.error(error);
      toast.error(error.message || "지점 추가에 실패했습니다.");
    }
  };

  const handleDeleteBranch = async (branch: string) => {
    if (!confirm(`'${branch}' 지점을 삭제하시겠습니까? (기존 직원들의 지점 정보는 유지됩니다)`)) return;
    try {
      const token = await auth.currentUser?.getIdToken();
      const codeToDelete = branchCodes[branch];
      const res = await fetch("/api/companies/branches", {
        method: "POST",
        headers: { 
          "Content-Type": "application/json",
          "Authorization": `Bearer ${token}`
        },
        body: JSON.stringify({
          action: "delete",
          companyCode: appUser!.company_code,
          branchName: branch,
          branchCodeToDelete: codeToDelete
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);

      toast.success(`'${branch}' 지점이 삭제되었습니다.`);
    } catch (error: any) {
      console.error(error);
      toast.error(error.message || "지점 삭제에 실패했습니다.");
    }
  };

  const handleRequestTransfer = async () => {
    if (!showTransferModal || !transferTargetBranch) return;
    const isDirectorOrAbove = RankWeight[appUser!.rank || "사원"] >= RankWeight["이사"] || appUser!.role === "master";

    if (transferTargetBranch === showTransferModal.branch) {
      toast.error("동일한 지점으로는 이동할 수 없습니다.");
      return;
    }
    
    // 이사/대표는 프리패스
    if (isDirectorOrAbove) {
      if (!confirm(`'${showTransferModal.user_name}'님을 즉시 '${transferTargetBranch}'(으)로 이동시키겠습니까?\n(기존 상세 권한은 초기화됩니다)`)) return;
      try {
        await updateDoc(doc(db, "Users", showTransferModal.uid), {
          branch: transferTargetBranch,
          custom_permissions: {}
        });
        toast.success("즉시 이동 및 권한 리셋이 완료되었습니다.");
        setShowTransferModal(null);
        setTransferTargetBranch("");
      } catch (error) {
        toast.error("이동 처리에 실패했습니다.");
      }
      return;
    }

    // 지점장은 승인 대기 로직
    try {
      const { addDoc, serverTimestamp } = await import("firebase/firestore");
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
    } catch (error) {
      toast.error("이동 요청에 실패했습니다.");
    }
  };

  const handleAcceptTransfer = async (transfer: BranchTransfer) => {
    if (!confirm(`'${transfer.staff_name}'님의 인사이동을 수락하시겠습니까?\n(수락 시 상세 권한이 기본값으로 리셋됩니다)`)) return;
    try {
      await updateDoc(doc(db, "Users", transfer.staff_uid), {
        branch: transfer.to_branch,
        custom_permissions: {}
      });
      await updateDoc(doc(db, "Companies", appUser!.company_code, "BranchTransfers", transfer.id), {
        status: "APPROVED"
      });
      toast.success("인사이동이 완료되었습니다.");
    } catch (error) {
      toast.error("처리에 실패했습니다.");
    }
  };

  const handleRejectTransfer = async (transfer: BranchTransfer) => {
    if (!confirm(`요청을 거절하시겠습니까?`)) return;
    try {
      await updateDoc(doc(db, "Companies", appUser!.company_code, "BranchTransfers", transfer.id), {
        status: "REJECTED"
      });
      toast.success("요청이 거절되었습니다.");
    } catch (error) {
      toast.error("처리에 실패했습니다.");
    }
  };

  if (!appUser) return null;

  const myRankWeight = RankWeight[appUser.rank || "사원"];
  const isManagerOrAbove = myRankWeight >= RankWeight["부장"];
  const isBranchManager = myRankWeight === RankWeight["지점장"];
  const isDirectorOrAbove = myRankWeight >= RankWeight["이사"] || appUser.role === "master";

  // Filter staff: Master/이사 see all, 지점장/이하 see only same branch.
  const visibleStaff = isDirectorOrAbove ? staff : staff.filter(s => s.branch === appUser.branch && appUser.branch);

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
            <div>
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
        </div>
      )}

      {/* 인사이동 요청 관리 패널 (받은 요청 / 보낸 요청) */}
      {(isBranchManager || isDirectorOrAbove) && transfers.filter(t => isDirectorOrAbove || t.to_branch === appUser.branch || t.from_branch === appUser.branch).length > 0 && (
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
                    <span className="text-xs text-neutral-500">요청자: {t.requested_by_name} | {t.requested_at?.toDate ? t.requested_at.toDate().toLocaleString() : ""}</span>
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
            {transfers.filter(t => t.status === "PENDING" && (isDirectorOrAbove || t.to_branch === appUser.branch || t.from_branch === appUser.branch)).length === 0 && (
              <div className="text-sm text-neutral-500 py-2">대기 중인 요청이 없습니다.</div>
            )}
          </div>
        </div>
      )}

      <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
        <table className="w-full text-left text-sm whitespace-nowrap">
          <thead className="bg-neutral-50 dark:bg-neutral-950 border-b border-neutral-200 dark:border-neutral-800">
            <tr>
              <th className="px-4 py-3 font-semibold text-neutral-600 dark:text-neutral-400">직원 이름</th>
              <th className="px-4 py-3 font-semibold text-neutral-600 dark:text-neutral-400">직급</th>
              <th className="px-4 py-3 font-semibold text-neutral-600 dark:text-neutral-400">지점</th>
              <th className="px-4 py-3 font-semibold text-neutral-600 dark:text-neutral-400">이메일</th>
              <th className="px-4 py-3 font-semibold text-neutral-600 dark:text-neutral-400">상태</th>
              <th className="px-4 py-3 font-semibold text-neutral-600 dark:text-neutral-400">가입 일자</th>
              <th className="px-4 py-3 font-semibold text-neutral-600 dark:text-neutral-400 text-right">관리</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {visibleStaff.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-neutral-500">등록된 직원이 없거나 볼 수 있는 권한이 없습니다.</td>
              </tr>
            ) : (
              visibleStaff.map(user => {
                const targetRankWeight = RankWeight[user.rank || "사원"];
                const isMe = user.uid === appUser.uid;
                // Edit rank/permissions: Must be 부장 or above AND strictly higher rank than target.
                const canEdit = !isMe && myRankWeight >= RankWeight["지점장"] && myRankWeight > targetRankWeight;
                const canDelete = !isMe && isDirectorOrAbove;
                const canApprove = !isMe && myRankWeight >= RankWeight["지점장"] && myRankWeight > targetRankWeight && user.is_approved === false;
                // Change Branch: Only 이사/대표
                const canEditBranch = isDirectorOrAbove;

                return (
                  <tr key={user.uid} className="hover:bg-neutral-50 dark:hover:bg-neutral-900/50">
                    <td className="px-4 py-3 font-medium text-neutral-900 dark:text-neutral-100">{user.user_name}</td>
                    <td className="px-4 py-3">
                      <select
                        value={user.rank || "사원"}
                        onChange={(e) => handleChangeRank(user.uid, user.user_name, e.target.value as RankType)}
                        disabled={!canEdit}
                        className="bg-transparent dark:bg-neutral-900 dark:text-white border border-neutral-300 dark:border-neutral-700 rounded px-2 py-1 text-sm focus:outline-none focus:border-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {(Object.keys(RankWeight) as RankType[]).map(rank => {
                          const w = RankWeight[rank];
                          const canPromoteTo = w < myRankWeight;
                          return (
                            <option 
                              key={rank} 
                              value={rank}
                              disabled={!canPromoteTo && rank !== user.rank}
                              className="bg-white text-neutral-900 dark:bg-neutral-800 dark:text-white"
                            >
                              {rank}
                            </option>
                          )
                        })}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      {canEditBranch ? (
                        <select
                          value={user.branch || ""}
                          onChange={(e) => handleChangeBranch(user.uid, user.user_name, e.target.value)}
                          className="bg-transparent dark:bg-neutral-900 dark:text-white border border-neutral-300 dark:border-neutral-700 rounded px-2 py-1 text-sm focus:outline-none focus:border-blue-500"
                        >
                          <option value="">(미지정)</option>
                          {companyBranches.map(b => (
                            <option key={b} value={b}>{b}</option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-neutral-700 dark:text-neutral-300">{user.branch || "-"}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-neutral-500">{user.email}</td>
                    <td className="px-4 py-3">
                      {user.is_approved === false ? (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400">
                          승인 대기
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400">
                          승인 완료
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-neutral-500">{user.joined_at?.toDate ? user.joined_at.toDate().toLocaleDateString() : "-"}</td>
                    <td className="px-4 py-3 text-right">
                      {canApprove && (
                        <button 
                          onClick={() => handleApproveStaff(user.uid, user.user_name)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors ml-2"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          승인
                        </button>
                      )}
                      {canDelete && (
                        <button 
                          onClick={() => handleRevokeStaff(user.uid, user.user_name)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-red-600 bg-red-50 hover:bg-red-100 dark:text-red-400 dark:bg-red-900/20 dark:hover:bg-red-900/40 rounded-lg transition-colors ml-2"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          삭제
                        </button>
                      )}
                      <button
                        onClick={() => {
                          const planLimits = getPlanLimits(appUser?.planType);
                          if (!planLimits.hasDetailedAccessControl) {
                            toast.error("상세 권한 제어는 프로 플랜 이상에서 사용할 수 있습니다.");
                            return;
                          }
                          setSelectedPermissionsUser(user);
                          setCustomPermissions(user.custom_permissions || {
                            canViewClients: true,
                            canViewOrders: true,
                            canViewTransactions: true
                          });
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-neutral-600 bg-neutral-100 hover:bg-neutral-200 dark:text-neutral-300 dark:bg-neutral-800 dark:hover:bg-neutral-700 rounded-lg transition-colors ml-2"
                      >
                        <Settings2 className="w-3.5 h-3.5" />
                        상세 권한
                      </button>
                      {canEdit && (
                        <button
                          onClick={() => setShowTransferModal(user)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-indigo-600 bg-indigo-50 hover:bg-indigo-100 dark:text-indigo-400 dark:bg-indigo-900/20 dark:hover:bg-indigo-900/40 rounded-lg transition-colors ml-2"
                        >
                          <UserCog className="w-3.5 h-3.5" />
                          이동
                        </button>
                      )}
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>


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
            {/* 시스템 권한 */}
            <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
              <button 
                onClick={() => setExpandedHelpSubCat(expandedHelpSubCat === 'sys1' ? null : 'sys1')}
                className="w-full px-4 py-3 bg-neutral-50 dark:bg-neutral-950 flex items-center justify-between text-left focus:outline-none"
              >
                <h4 className="font-semibold text-neutral-800 dark:text-neutral-200">(기본 권한)</h4>
                {expandedHelpSubCat === 'sys1' ? <ChevronUp className="w-4 h-4 text-neutral-400" /> : <ChevronDown className="w-4 h-4 text-neutral-400" />}
              </button>
              {expandedHelpSubCat === 'sys1' && (
                <div className="p-4 bg-white dark:bg-neutral-900 text-sm text-neutral-600 dark:text-neutral-400">
                  <ul className="list-disc pl-5 space-y-1">
                    <li><strong className="text-neutral-700 dark:text-neutral-300">거래처 / 발주 / 입출고 내역:</strong> 시스템의 기본이 되는 데이터 접근 권한입니다. 끄면 메뉴에 진입할 수 없습니다.</li>
                  </ul>
                </div>
              )}
            </div>

            <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
              <button 
                onClick={() => setExpandedHelpSubCat(expandedHelpSubCat === 'sys2' ? null : 'sys2')}
                className="w-full px-4 py-3 bg-neutral-50 dark:bg-neutral-950 flex items-center justify-between text-left focus:outline-none"
              >
                <h4 className="font-semibold text-neutral-800 dark:text-neutral-200">(ERP 프리미엄 권한)</h4>
                {expandedHelpSubCat === 'sys2' ? <ChevronUp className="w-4 h-4 text-neutral-400" /> : <ChevronDown className="w-4 h-4 text-neutral-400" />}
              </button>
              {expandedHelpSubCat === 'sys2' && (
                <div className="p-4 bg-white dark:bg-neutral-900 text-sm text-neutral-600 dark:text-neutral-400">
                  <ul className="list-disc pl-5 space-y-1">
                    <li><strong className="text-neutral-700 dark:text-neutral-300">스마트 회계 / 영업 / 생산:</strong> 회사의 주요 비즈니스 모듈 접근 권한입니다.</li>
                    <li><strong className="text-neutral-700 dark:text-neutral-300">다목적 전자결재:</strong> 모든 직원이 결재를 올리고 승인할 수 있도록 돕는 메뉴입니다.</li>
                  </ul>
                </div>
              )}
            </div>

            <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
              <button 
                onClick={() => setExpandedHelpSubCat(expandedHelpSubCat === 'sys3' ? null : 'sys3')}
                className="w-full px-4 py-3 bg-neutral-50 dark:bg-neutral-950 flex items-center justify-between text-left focus:outline-none"
              >
                <h4 className="font-semibold text-neutral-800 dark:text-neutral-200">(인사 & 급여 특별 권한)</h4>
                {expandedHelpSubCat === 'sys3' ? <ChevronUp className="w-4 h-4 text-neutral-400" /> : <ChevronDown className="w-4 h-4 text-neutral-400" />}
              </button>
              {expandedHelpSubCat === 'sys3' && (
                <div className="p-4 bg-white dark:bg-neutral-900 text-sm text-neutral-600 dark:text-neutral-400">
                  <ul className="list-disc pl-5 space-y-1">
                    <li><strong className="text-neutral-700 dark:text-neutral-300">인사 & 급여 관리:</strong> 직원의 근태, 본인의 급여명세, 휴가 관리를 이용할 수 있는 권한입니다.</li>
                    <li><strong className="text-indigo-600 dark:text-indigo-400">전체 직원 급여 명세 열람 권한:</strong> (대표 전용) 해당 직원이 회사의 **모든 직원 급여 명세 및 알람**을 관리할 수 있도록 승인하는 최고 관리 권한입니다. 오직 최고 관리자(master/대표)만 부여 및 회수할 수 있습니다.</li>
                  </ul>
                </div>
              )}
            </div>

            {/* 직급별 권한 및 인사이동 */}
            <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
              <button 
                onClick={() => setExpandedHelpSubCat(expandedHelpSubCat === 'rank1' ? null : 'rank1')}
                className="w-full px-4 py-3 bg-neutral-50 dark:bg-neutral-950 flex items-center justify-between text-left focus:outline-none"
              >
                <h4 className="font-semibold text-neutral-800 dark:text-neutral-200">(직급별 권한 안내)</h4>
                {expandedHelpSubCat === 'rank1' ? <ChevronUp className="w-4 h-4 text-neutral-400" /> : <ChevronDown className="w-4 h-4 text-neutral-400" />}
              </button>
              {expandedHelpSubCat === 'rank1' && (
                <div className="p-4 bg-white dark:bg-neutral-900 text-sm text-neutral-600 dark:text-neutral-400">
                  <ul className="space-y-3">
                    <li className="flex items-start gap-2">
                      <div className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-1.5 shrink-0" />
                      <div>
                        <strong className="text-neutral-900 dark:text-neutral-100">대표 (Master) / 이사</strong>: 전사(모든 지점) 조회 및 관리 권한이 있습니다. 지점을 생성하거나 수정/삭제할 수 있으며, 전 직원의 지점 이동, 직급 변경, 권한 설정이 가능합니다. [인사/급여 관리] 메뉴에서도 '전지점' 및 '특정 지점별' 필터링이 가능합니다.
                      </div>
                    </li>
                    <li className="flex items-start gap-2">
                      <div className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-1.5 shrink-0" />
                      <div>
                        <strong className="text-neutral-900 dark:text-neutral-100">지점장</strong>: 본인이 속한 지점 내의 인원만 조회하고 관리할 수 있습니다. 지점 내 하위 직급자의 가입 승인, 직급 변경(본인 미만), 권한 부여가 가능하며 타 지점으로 인원을 이동시킬 수 없습니다.
                      </div>
                    </li>
                    <li className="flex items-start gap-2">
                      <div className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-1.5 shrink-0" />
                      <div>
                        <strong className="text-neutral-900 dark:text-neutral-100">사원 ~ 부장</strong>: 본인의 권한에 따라 각 모듈(인사, 회계 등)에 접근합니다. 단, 조회 가능한 데이터는 항상 본인이 속한 지점으로 제한됩니다. (예: 급여 관리 권한이 부여된 일반 직원도 본인 지점의 급여만 조회 가능)
                      </div>
                    </li>
                  </ul>
                </div>
              )}
            </div>

            <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
              <button 
                onClick={() => setExpandedHelpSubCat(expandedHelpSubCat === 'rank2' ? null : 'rank2')}
                className="w-full px-4 py-3 bg-neutral-50 dark:bg-neutral-950 flex items-center justify-between text-left focus:outline-none"
              >
                <h4 className="font-semibold text-indigo-700 dark:text-indigo-400">(인사이동 및 권한 리셋 안내)</h4>
                {expandedHelpSubCat === 'rank2' ? <ChevronUp className="w-4 h-4 text-neutral-400" /> : <ChevronDown className="w-4 h-4 text-neutral-400" />}
              </button>
              {expandedHelpSubCat === 'rank2' && (
                <div className="p-4 bg-white dark:bg-neutral-900 text-sm text-neutral-600 dark:text-neutral-400">
                  <p className="mt-1 leading-relaxed">
                    - <b>지점장</b>은 직원 목록에서 [이동] 버튼을 눌러 타 지점으로 직원을 보낼 수 있습니다. 이 때, 타 지점장이 해당 요청을 [수락]해야 이동이 완료됩니다.<br/>
                    - <b>이사/대표</b>는 타 지점장 수락 대기 없이 즉각적으로 인원 이동(프리패스)이 가능합니다.<br/>
                    - <b>권한 초기화</b>: 직원이 타 지점으로 이동(수락)되는 즉시, 기존에 보유했던 모든 상세 권한(급여 열람권 등)은 빈 값(기본 권한)으로 안전하게 리셋됩니다. 도착한 지점의 지점장이 새로 룰에 맞게 권한을 다시 부여해야 합니다.<br/>
                    - <b>과거 데이터 유지</b>: 직원의 소속 지점이 바뀌더라도 과거의 근태 기록, 급여 명세 등은 절대 삭제되지 않으며 새로운 지점 데이터로 자동 이관되어 정상적으로 유지됩니다.
                  </p>
                </div>
              )}
            </div>

          </div>
        )}
      </div>

      {/* 상세 권한 모달 */}
      {selectedPermissionsUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl p-6 w-full max-w-md shadow-xl">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-bold text-neutral-900 dark:text-white flex items-center gap-2">
                <Settings2 className="w-5 h-5 text-blue-500" />
                {selectedPermissionsUser.user_name} 권한 설정
              </h3>
              <button 
                onClick={() => setSelectedPermissionsUser(null)}
                className="p-1 text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            
              <div className="space-y-6">
                <div>
                  <h4 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-3">기본 권한 (Basic)</h4>
                  <div className="space-y-3">
                    {[
                      { key: 'canViewClients', label: '거래처 관리 접근 권한' },
                      { key: 'canViewOrders', label: '발주 시스템 접근 권한' },
                      { key: 'canViewTransactions', label: '입출고 내역 접근 권한' },
                    ].map((item) => (
                      <div key={item.key} className="flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl">
                        <span className="text-sm font-medium text-neutral-700 dark:text-neutral-300">
                          {item.label}
                        </span>
                        <label className="relative inline-flex items-center cursor-pointer">
                          <input 
                            type="checkbox" 
                            className="sr-only peer"
                            checked={customPermissions[item.key as keyof UserPermissions] ?? true}
                            onChange={(e) => setCustomPermissions({
                              ...customPermissions,
                              [item.key]: e.target.checked
                            })}
                          />
                          <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none peer-focus:ring-4 peer-focus:ring-blue-300 dark:peer-focus:ring-blue-800 rounded-full peer dark:bg-gray-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-blue-600"></div>
                        </label>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h4 className="text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-3">ERP 권한 (Premium)</h4>
                  <div className="space-y-3">
                    {[
                      { key: 'canViewFinance', label: '스마트 회계 & 자금 접근 권한' },
                      { key: 'canViewSales', label: '영업 & 구매 사이클 접근 권한' },
                      { key: 'canViewProduction', label: '생산 & 다단계 BOM 접근 권한' },
                      { key: 'canViewHR', label: '인사 & 급여 관리 접근 권한' },
                      { key: 'canViewApproval', label: '다목적 전자결재 접근 권한' },
                      { key: 'canViewAllPayroll', label: '전체 직원 급여 명세 열람 권한 (대표 전용)' },
                    ].map((item) => {
                      const isRestricted = item.key === 'canViewAllPayroll' && appUser?.role !== 'master' && appUser?.rank !== '대표';
                      return (
                <div key={item.key} className="flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl">
                  <span className={`text-sm font-medium ${isRestricted ? 'text-neutral-400' : 'text-neutral-700 dark:text-neutral-300'}`}>
                    {item.label}
                  </span>
                  <label className="relative inline-flex items-center cursor-pointer" onClick={() => { if(isRestricted) toast.error('이 권한은 대표만 부여할 수 있습니다.') }}>
                    <input 
                      type="checkbox" 
                      className="sr-only peer"
                      disabled={isRestricted}
                      checked={customPermissions[item.key as keyof UserPermissions] ?? (item.key === 'canViewAllPayroll' ? false : true)}
                      onChange={(e) => setCustomPermissions({
                        ...customPermissions,
                        [item.key]: e.target.checked
                      })}
                    />
                    <div className={`w-11 h-6 peer-focus:outline-none rounded-full peer dark:bg-neutral-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-blue-600 ${isRestricted ? 'bg-neutral-200 opacity-50 cursor-not-allowed' : 'bg-neutral-300'}`}></div>
                  </label>
                </div>
              )})}
                  </div>
                </div>
              </div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-4 px-1 mb-8">
                * 비활성화 시 해당 직원은 지정된 메뉴에 접근할 수 없습니다. (단, 관리자 등급 이상은 권한 제한의 영향을 받지 않을 수 있습니다.)
              </p>
            <div className="flex gap-3">
              <button
                onClick={() => setSelectedPermissionsUser(null)}
                className="flex-1 px-4 py-2 text-sm font-medium text-neutral-700 bg-neutral-100 hover:bg-neutral-200 dark:text-neutral-300 dark:bg-neutral-800 dark:hover:bg-neutral-700 rounded-xl transition-colors"
              >
                취소
              </button>
              <button
                onClick={handleSavePermissions}
                disabled={isUpdatingPermissions}
                className="flex-1 px-4 py-2 text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition-colors disabled:opacity-50"
              >
                {isUpdatingPermissions ? "저장 중..." : "저장하기"}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* 💡 직급별 권한 안내 */}
      <div className="mt-8 bg-blue-50 dark:bg-blue-900/10 border border-blue-100 dark:border-blue-900/30 rounded-2xl p-6">
        <h3 className="text-lg font-bold text-blue-900 dark:text-blue-300 flex items-center gap-2 mb-4">
          <Settings2 className="w-5 h-5" />
          💡 직급별 권한 및 관리 범위 안내
        </h3>
        <ul className="space-y-3 text-sm text-neutral-700 dark:text-neutral-300">
          <li className="flex items-start gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-1.5 shrink-0" />
            <div>
              <strong className="text-neutral-900 dark:text-neutral-100">대표 (Master) / 이사</strong>: 전사(모든 지점) 조회 및 관리 권한이 있습니다. 지점을 생성하거나 수정/삭제할 수 있으며, 전 직원의 지점 이동, 직급 변경, 권한 설정이 가능합니다. [인사/급여 관리] 메뉴에서도 '전지점' 및 '특정 지점별' 필터링이 가능합니다.
            </div>
          </li>
          <li className="flex items-start gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-1.5 shrink-0" />
            <div>
              <strong className="text-neutral-900 dark:text-neutral-100">지점장</strong>: 본인이 속한 지점 내의 인원만 조회하고 관리할 수 있습니다. 지점 내 하위 직급자의 가입 승인, 직급 변경(본인 미만), 권한 부여가 가능하며 타 지점으로 인원을 이동시킬 수 없습니다.
            </div>
          </li>
          <li className="flex items-start gap-2">
            <div className="w-1.5 h-1.5 rounded-full bg-blue-500 mt-1.5 shrink-0" />
            <div>
              <strong className="text-neutral-900 dark:text-neutral-100">사원 ~ 부장</strong>: 본인의 권한에 따라 각 모듈(인사, 회계 등)에 접근합니다. 단, 조회 가능한 데이터는 항상 본인이 속한 지점으로 제한됩니다. (예: 급여 관리 권한이 부여된 일반 직원도 본인 지점의 급여만 조회 가능)
            </div>
          </li>
          <li className="flex items-start gap-2 mt-4 pt-4 border-t border-blue-200 dark:border-blue-800">
            <div className="w-1.5 h-1.5 rounded-full bg-indigo-500 mt-1.5 shrink-0" />
            <div>
              <strong className="text-indigo-900 dark:text-indigo-300">인사이동 및 권한 리셋 관련 안내 사항</strong>
              <p className="mt-1">
                - <b>지점장</b>은 직원 목록에서 [이동] 버튼을 눌러 타 지점으로 직원을 보낼 수 있습니다. 이 때, 타 지점장이 해당 요청을 [수락]해야 이동이 완료됩니다.<br/>
                - <b>이사/대표</b>는 타 지점장 수락 대기 없이 즉각적으로 인원 이동(프리패스)이 가능합니다.<br/>
                - <b>권한 초기화</b>: 직원이 타 지점으로 이동(수락)되는 즉시, 기존에 보유했던 모든 상세 권한(급여 열람권 등)은 빈 값(기본 권한)으로 안전하게 리셋됩니다. 도착한 지점의 지점장이 새로 룰에 맞게 권한을 다시 부여해야 합니다.<br/>
                - <b>과거 데이터 유지</b>: 직원의 소속 지점이 바뀌더라도 과거의 근태 기록, 급여 명세 등은 절대 삭제되지 않으며 새로운 지점 데이터로 자동 이관되어 정상적으로 유지됩니다.
              </p>
            </div>
          </li>
        </ul>
      </div>

      {/* 인사이동 요청 모달 */}
      {showTransferModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white dark:bg-neutral-900 rounded-2xl w-full max-w-sm p-6 shadow-xl animate-in fade-in zoom-in-95">
            <div className="flex items-center justify-between mb-6">
              <h3 className="text-lg font-bold dark:text-white">직원 인사이동 요청</h3>
              <button onClick={() => {setShowTransferModal(null); setTransferTargetBranch("");}} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200">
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
              {companyBranches.filter(b => b !== appUser.branch).map(b => (
                <option key={b} value={b}>{b}</option>
              ))}
            </select>

            <div className="flex gap-2 justify-end">
              <button onClick={() => {setShowTransferModal(null); setTransferTargetBranch("");}} className="px-4 py-2 text-sm font-medium text-neutral-600 bg-neutral-100 hover:bg-neutral-200 dark:text-neutral-300 dark:bg-neutral-800 dark:hover:bg-neutral-700 rounded-lg">
                취소
              </button>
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
                placeholder="새 지점 이름 (예: 강남지점)"
                className="flex-1 px-3 py-2 border border-neutral-300 dark:border-neutral-700 rounded-lg bg-transparent focus:outline-none focus:border-blue-500"
              />
              <button onClick={handleAddBranch} className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 font-medium whitespace-nowrap">
                추가
              </button>
            </div>

            <ul className="space-y-2 max-h-60 overflow-y-auto">
              {companyBranches.length === 0 ? (
                <li className="text-center text-neutral-500 py-4">등록된 지점이 없습니다.</li>
              ) : (
                companyBranches.map(branch => (
                  <li key={branch} className="flex items-center justify-between p-3 bg-neutral-50 dark:bg-neutral-800 rounded-lg">
                    <div className="flex flex-col">
                      <span className="font-medium dark:text-white">{branch}</span>
                      {branchCodes[branch] && (
                        <div className="flex items-center gap-2 mt-1">
                          <span className="text-xs font-mono bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300 px-1.5 py-0.5 rounded">
                            코드: {branchCodes[branch]}
                          </span>
                          <button 
                            onClick={() => {
                              navigator.clipboard.writeText(branchCodes[branch]);
                              toast.success("지점 코드가 복사되었습니다.");
                            }}
                            className="text-neutral-400 hover:text-blue-600 transition-colors"
                            title="코드 복사"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                    <button onClick={() => handleDeleteBranch(branch)} className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-900/30 rounded-md">
                      <Trash2 className="w-4 h-4" />
                    </button>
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
