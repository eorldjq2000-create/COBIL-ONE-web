"use client";

import { useEffect, useState } from "react";
import { collection, query, where, onSnapshot, doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth, RankType, RankWeight } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { Users, Copy, Trash2, ShieldCheck, UserCog, Lock, Settings2 } from "lucide-react";
import { getPlanLimits } from "@/lib/planLimits";

interface StaffUser {
  uid: string;
  user_name: string;
  email: string;
  role: string;
  rank?: RankType;
  joined_at: any;
}

export default function StaffManagement() {
  const { appUser } = useAuth();
  const [staff, setStaff] = useState<StaffUser[]>([]);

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

  if (!appUser) return null;

  const myRankWeight = RankWeight[appUser.rank || "사원"];
  const isManagerOrAbove = myRankWeight >= RankWeight["부장"];

  return (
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
              <th className="px-4 py-3 font-semibold text-neutral-600 dark:text-neutral-400">가입 일자</th>
              <th className="px-4 py-3 font-semibold text-neutral-600 dark:text-neutral-400 text-right">관리</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {staff.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-neutral-500">등록된 직원이 없습니다.</td>
              </tr>
            ) : (
              staff.map(user => {
                const targetRankWeight = RankWeight[user.rank || "사원"];
                const isMe = user.uid === appUser.uid;
                const canEdit = !isMe && myRankWeight >= RankWeight["부장"] && myRankWeight > targetRankWeight;
                const canDelete = !isMe && (appUser.role === "master" || myRankWeight === RankWeight["대표"]);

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
                    <td className="px-4 py-3 text-neutral-500">{user.joined_at?.toDate ? user.joined_at.toDate().toLocaleDateString() : "-"}</td>
                    <td className="px-4 py-3 text-right">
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
                          toast.info("상세 권한 설정 기능은 준비 중입니다.");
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
  );
}
