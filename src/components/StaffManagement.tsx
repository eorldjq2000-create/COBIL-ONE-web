"use client";

import { useEffect, useState } from "react";
import { useStaffManagement, StaffUser, PermTab } from "@/hooks/useStaffManagement";
import StaffCardModal from "./hr/StaffCardModal";
import { Building2, ChevronUp, ChevronDown, UserCog, Settings2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { doc, updateDoc, deleteDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useAuth } from "@/contexts/AuthContext";

export type WorkType = '근무자' | '퇴직자' | '프리랜서' | '알바';

export default function StaffManagement() {
  const { appUser } = useAuth();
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
    expandedBranchSections,
    setExpandedBranchSections,
    expandedWorkTypeSections,
    setExpandedWorkTypeSections,
    callApi
  } = useStaffManagement();

  const companyCode = appUser?.company_code || '';

  const handleOpenPermissions = (user: StaffUser) => {
    setSelectedPermissionsUser(user);
    setCustomPermissions(user.custom_permissions || {});
  };

  const handleSavePermissions = async () => {
    if (!selectedPermissionsUser || !companyCode) return;
    setIsUpdatingPermissions(true);
    try {
      const userRef = doc(db, "Users", selectedPermissionsUser.uid);
      await updateDoc(userRef, {
        custom_permissions: customPermissions,
        updated_at: serverTimestamp()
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
      const userRef = doc(db, "Users", user.uid);
      await updateDoc(userRef, {
        is_approved: !user.is_approved,
        updated_at: serverTimestamp()
      });
      toast.success(user.is_approved ? "승인 취소 처리 완료" : "직원 승인 완료");
    } catch (e) {
      console.error(e);
      toast.error("상태 변경 실패");
    }
  };

  const handleWorkTypeChange = async (user: StaffUser, type: WorkType) => {
    try {
      const userRef = doc(db, "Users", user.uid);
      await updateDoc(userRef, {
        work_type: type,
        updated_at: serverTimestamp()
      });
      toast.success(`"${user.user_name}"님의 근무형태가 [${type}]로 수정되었습니다.`);
    } catch (e) {
      console.error(e);
      toast.error("근무형태 변경 실패");
    }
  };

  const handleRankChange = async (user: StaffUser, rank: string) => {
    try {
      const userRef = doc(db, "Users", user.uid);
      await updateDoc(userRef, {
        rank,
        updated_at: serverTimestamp()
      });
      toast.success(`"${user.user_name}"님의 직급이 [${rank}]로 수정되었습니다.`);
    } catch (e) {
      console.error(e);
      toast.error("직급 변경 실패");
    }
  };

  const toggleBranchSection = (branch: string) => {
    setExpandedBranchSections(prev => ({ ...prev, [branch]: prev[branch] === false }));
  };

  const activeBranches = companyBranches.length > 0 ? companyBranches : ['본사'];
  const workTypes: WorkType[] = ['근무자', '알바', '프리랜서', '퇴직자'];

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl p-5 shadow-sm space-y-4">
        <div className="flex items-center justify-between border-b dark:border-neutral-800 pb-3">
          <h3 className="font-extrabold text-gray-800 dark:text-gray-100 flex items-center gap-2">
            👥 임직원 권한 승인 및 관리
          </h3>
          <span className="text-xs text-gray-400">* 신규 승인 및 지점별 권한을 설정할 수 있습니다.</span>
        </div>

        <div className="space-y-4">
          {activeBranches.map(branch => {
            const branchStaff = staff.filter(s => (s.branch || '본사') === branch);
            const isExpanded = expandedBranchSections[branch] !== false;

            return (
              <div key={branch} className="border border-gray-200 dark:border-neutral-850 rounded-xl overflow-hidden">
                <button
                  onClick={() => toggleBranchSection(branch)}
                  className="w-full flex items-center justify-between p-4 bg-gray-50 dark:bg-neutral-950 hover:bg-gray-100 dark:hover:bg-neutral-900 transition-colors"
                >
                  <div className="flex items-center gap-3">
                    <Building2 className="w-4 h-4 text-indigo-500" />
                    <span className="font-bold text-gray-800 dark:text-gray-100">{branch} 지점</span>
                    <span className="px-2 py-0.5 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold rounded-full">{branchStaff.length}명</span>
                  </div>
                  {isExpanded ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
                </button>

                {isExpanded && (
                  <div className="p-4 space-y-6 bg-white dark:bg-neutral-900">
                    {branchStaff.length === 0 ? (
                      <div className="py-6 text-center text-gray-400 text-sm">이 지점에 소속된 직원이 없습니다.</div>
                    ) : (
                      workTypes.map(wt => {
                        const typeStaff = branchStaff.filter(s => (s.work_type || '근무자') === wt);
                        if (typeStaff.length === 0) return null;

                        return (
                          <div key={wt} className="space-y-2">
                            <h4 className="font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-2 mb-3">
                              <span className="w-1.5 h-4 bg-indigo-500 rounded-full"></span>
                              {wt} <span className="text-xs text-gray-400 font-normal">({typeStaff.length}명)</span>
                            </h4>

                            <div className="border border-gray-100 dark:border-neutral-850 rounded-lg overflow-hidden font-medium">
                              <table className="w-full text-sm">
                                <thead className="bg-gray-50 dark:bg-neutral-800 text-xs text-gray-500">
                                  <tr>
                                    <th className="px-4 py-2.5 text-left">이름</th>
                                    <th className="px-4 py-2.5 text-left">이메일</th>
                                    <th className="px-4 py-2.5 text-center">직급</th>
                                    <th className="px-4 py-2.5 text-center">근무형태</th>
                                    <th className="px-4 py-2.5 text-center">승인상태</th>
                                    <th className="px-4 py-2.5 text-center w-28">액션</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 dark:divide-neutral-850">
                                  {typeStaff.map(member => (
                                    <tr key={member.uid} className="hover:bg-gray-50 dark:hover:bg-neutral-850/50">
                                      <td className="px-4 py-3 font-bold">{member.user_name}</td>
                                      <td className="px-4 py-3 font-mono text-xs text-gray-500">{member.email}</td>
                                      <td className="px-4 py-3 text-center">
                                        <select
                                          value={member.rank || '사원'}
                                          onChange={e => handleRankChange(member, e.target.value)}
                                          className="px-2 py-1 border border-gray-250 dark:border-neutral-700 bg-transparent rounded text-xs"
                                        >
                                          <option value="대표">대표</option>
                                          <option value="이사">이사</option>
                                          <option value="부장">부장</option>
                                          <option value="과장">과장</option>
                                          <option value="대리">대리</option>
                                          <option value="사원">사원</option>
                                        </select>
                                      </td>
                                      <td className="px-4 py-3 text-center">
                                        <select
                                          value={member.work_type || '근무자'}
                                          onChange={e => handleWorkTypeChange(member, e.target.value as WorkType)}
                                          className="px-2 py-1 border border-gray-250 dark:border-neutral-700 bg-transparent rounded text-xs"
                                        >
                                          <option value="근무자">근무자</option>
                                          <option value="알바">알바</option>
                                          <option value="프리랜서">프리랜서</option>
                                          <option value="퇴직자">퇴직자</option>
                                        </select>
                                      </td>
                                      <td className="px-4 py-3 text-center">
                                        <button
                                          onClick={() => handleToggleApprove(member)}
                                          className={`px-2 py-1 rounded text-xs font-semibold ${
                                            member.is_approved 
                                              ? 'bg-green-50 text-green-700' 
                                              : 'bg-red-50 text-red-600 animate-pulse'
                                          }`}
                                        >
                                          {member.is_approved ? '승인됨' : '대기중'}
                                        </button>
                                      </td>
                                      <td className="px-4 py-3 text-center flex justify-center gap-1.5">
                                        <button
                                          onClick={() => handleOpenPermissions(member)}
                                          className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-600 rounded text-xs font-bold transition flex items-center gap-0.5"
                                        >
                                          <Settings2 className="w-3 h-3" /> 권한설정
                                        </button>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {selectedPermissionsUser && (
        <StaffCardModal
          isOpen={!!selectedPermissionsUser}
          onClose={() => setSelectedPermissionsUser(null)}
          user={selectedPermissionsUser}
          permTab={permTab}
          setPermTab={setPermTab}
          customPermissions={customPermissions}
          setCustomPermissions={setCustomPermissions}
          isUpdating={isUpdatingPermissions}
          onSave={handleSavePermissions}
        />
      )}
    </div>
  );
}
