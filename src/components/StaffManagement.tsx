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
}

export default function StaffManagement() {
  const { appUser } = useAuth();
  const [staff, setStaff] = useState<StaffUser[]>([]);
  const [selectedPermissionsUser, setSelectedPermissionsUser] = useState<StaffUser | null>(null);
  const [customPermissions, setCustomPermissions] = useState<UserPermissions>({});
  const [isUpdatingPermissions, setIsUpdatingPermissions] = useState(false);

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

  if (!appUser) return null;

  const myRankWeight = RankWeight[appUser.rank || "사원"];
  const isManagerOrAbove = myRankWeight >= RankWeight["부장"];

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
                <button onClick={copyCompanyCode} className="p-2 hover:bg-neutral-200 dark:hover:bg-neutral-800 rounded-lg transition-colors">
                  <Copy className="w-5 h-5 text-neutral-500" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden">
        <table className="w-full text-left text-sm whitespace-nowrap">
          <thead className="bg-neutral-50 dark:bg-neutral-950 border-b border-neutral-200 dark:border-neutral-800">
            <tr>
              <th className="px-4 py-3 font-semibold text-neutral-600 dark:text-neutral-400">직원 이름</th>
              <th className="px-4 py-3 font-semibold text-neutral-600 dark:text-neutral-400">직급</th>
              <th className="px-4 py-3 font-semibold text-neutral-600 dark:text-neutral-400">이메일</th>
              <th className="px-4 py-3 font-semibold text-neutral-600 dark:text-neutral-400">상태</th>
              <th className="px-4 py-3 font-semibold text-neutral-600 dark:text-neutral-400">가입 일자</th>
              <th className="px-4 py-3 font-semibold text-neutral-600 dark:text-neutral-400 text-right">관리</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {staff.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-neutral-500">등록된 직원이 없습니다.</td>
              </tr>
            ) : (
              staff.map(user => {
                const targetRankWeight = RankWeight[user.rank || "사원"];
                const isMe = user.uid === appUser.uid;
                const canEdit = !isMe && myRankWeight >= RankWeight["부장"] && myRankWeight > targetRankWeight;
                const canDelete = !isMe && (appUser.role === "master" || myRankWeight === RankWeight["대표"]);
                const canApprove = !isMe && myRankWeight >= RankWeight["부장"] && user.is_approved === false;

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
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>


    </section>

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
                    <div className="w-11 h-6 bg-neutral-300 peer-focus:outline-none rounded-full peer dark:bg-neutral-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-blue-600"></div>
                  </label>
                </div>
              ))}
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
    </>
  );
}
