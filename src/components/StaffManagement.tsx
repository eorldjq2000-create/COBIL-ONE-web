"use client";

import React, { useState } from "react";
import { useAuth, RankWeight, RankType } from "@/contexts/AuthContext";
import { useStaffManagement, StaffUser, PermTab } from "@/hooks/useStaffManagement";
import StaffCardModal from "./hr/StaffCardModal";
import BranchManagementModal from "./hr/BranchManagementModal";
import TransferRequestModal from "./hr/TransferRequestModal";
import { Building2, ChevronUp, ChevronDown, UserCog, Settings2, Trash2, Copy, ShieldCheck, MessageSquareQuote } from "lucide-react";
import { toast } from "sonner";
import { doc, serverTimestamp } from "firebase/firestore";
import { db, auth } from "@/lib/firebase";
import { SarExtractionModal } from "@/app/[lang]/hr/recruiting/components/SarExtractionModal";
import { Feedback4AModal } from "@/app/[lang]/hr/evaluation/components/Feedback4AModal";
export type WorkType = '근무자' | '퇴직자' | '프리랜서' | '알바';

export default function StaffManagement() {
  const { appUser } = useAuth();
  const [sarMember, setSarMember] = useState<StaffUser | null>(null);
  const [feedbackMember, setFeedbackMember] = useState<StaffUser | null>(null);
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
    editingBranch,
    editingBranchName,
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
    handleRejectTransfer
  } = useStaffManagement();

  const handleBranchChange = async (user: StaffUser, targetBranch: string) => {
    if (!confirm(`"${user.user_name}"님을 즉시 "${targetBranch}"(으)로 발령하겠습니까?\n(기존 권한은 기본값으로 리셋됩니다)`)) return;
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/companies/staff-update", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({
          action: "immediateTransfer",
          targetUid: user.uid,
          payload: { toBranch: targetBranch }
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "발령 처리에 실패했습니다.");
      toast.success(`"${user.user_name}"님의 소속 지점이 [${targetBranch}]로 변경되었습니다.`);
    } catch (e: any) {
      console.error(e);
      toast.error(e.message || "지점 변경 실패");
    }
  };

  const company_code_str = appUser?.company_code || '';

  // 1. 현재 로그인 유저 권한 정보 계산
  const myRankWeight = RankWeight[appUser?.rank || "사원"];
  const isManagerOrAbove = myRankWeight >= RankWeight["부장"];
  const isBranchManager = myRankWeight === RankWeight["지점장"];
  const isDirectorOrAbove = myRankWeight >= RankWeight["이사"] || appUser?.role === "master";

  const handleSavePermissions = async () => {
    if (!selectedPermissionsUser || !company_code_str) return;
    setIsUpdatingPermissions(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/hr/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({
          targetUid: selectedPermissionsUser.uid,
          updates: { custom_permissions: customPermissions }
        })
      });
      if (!res.ok) throw new Error("권한 변경 실패");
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
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/hr/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({
          targetUid: user.uid,
          updates: { is_approved: !user.is_approved }
        })
      });
      if (!res.ok) throw new Error("상태 변경 실패");
      toast.success(user.is_approved ? "승인 취소 처리 완료" : "직원 승인 완료");
    } catch (e) {
      console.error(e);
      toast.error("상태 변경 실패");
    }
  };

  const handleWorkTypeChange = async (user: StaffUser, type: WorkType) => {
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/hr/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({
          targetUid: user.uid,
          updates: { work_type: type }
        })
      });
      if (!res.ok) throw new Error("근무형태 변경 실패");
      toast.success(`"${user.user_name}"님의 근무형태가 [${type}]로 수정되었습니다.`);
    } catch (e) {
      console.error(e);
      toast.error("근무형태 변경 실패");
    }
  };

  const handleRankChange = async (user: StaffUser, rank: string) => {
    // 2중 가드: 대표가 아니면서 대상을 본인 이상 직급으로 승격시키려 할 때 차단
    const isMasterUser = appUser?.role === 'master';
    const nextRankWeight = RankWeight[rank as RankType] || 1;
    if (!isMasterUser && myRankWeight <= nextRankWeight) {
      toast.error("본인과 같거나 높은 직급으로는 승급 변경 권한이 없습니다.");
      return;
    }

    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch("/api/hr/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({
          targetUid: user.uid,
          updates: { rank }
        })
      });
      if (!res.ok) throw new Error("직급 변경 실패");
      toast.success(`"${user.user_name}"님의 직급이 [${rank}]로 수정되었습니다.`);
    } catch (e) {
      console.error(e);
      toast.error("직급 변경 실패");
    }
  };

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

  const toggleBranchSection = (branch: string) => {
    setExpandedBranchSections(prev => ({ ...prev, [branch]: prev[branch] === false }));
  };

  const activeBranches = companyBranches.includes('본사') 
    ? companyBranches 
    : ['본사', ...companyBranches];
  const workTypes: WorkType[] = ['근무자', '알바', '프리랜서', '퇴직자'];

  return (
    <div className="space-y-6">
      {/* 2. 회사 식별 코드 및 지점 개설 제어부 (권한 제어 복구) */}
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

      {/* 3. 인사이동 발령 요청 알림판 복구 */}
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

      {/* 4. 임직원 관리 및 지점별 목록 */}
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
                              <span className="w-1.5 h-4 bg-indigo-50 rounded-full"></span>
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
                                    <th className="px-4 py-2.5 text-center">마케팅동의</th>
                                    <th className="px-4 py-2.5 text-center w-36">액션</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 dark:divide-neutral-850">
                                  {typeStaff.map(member => {
                                    const memberRankWeight = RankWeight[member.rank || "사원"] || 1;
                                    const isMe = member.uid === appUser?.uid;
                                    // 권한 가드: 대표/이사 이상이거나, 본인 직급보다 낮을 때만 제어가능 (본인 직급 변경 불가)
                                    const canManageMember = !isMe && (isDirectorOrAbove || (isManagerOrAbove && myRankWeight > memberRankWeight));

                                    return (
                                      <tr key={member.uid} className="hover:bg-gray-50 dark:hover:bg-neutral-850/50">
                                        <td className="px-4 py-3 font-bold text-gray-800 dark:text-white">{member.user_name}</td>
                                        <td className="px-4 py-3 font-mono text-xs text-gray-500">{member.email}</td>
                                        <td className="px-4 py-3 text-center">
                                            <select
                                              disabled={!canManageMember}
                                              value={member.role === 'master' ? '대표' : (member.rank || '사원')}
                                              onChange={e => handleRankChange(member, e.target.value)}
                                              className="px-2 py-1 border border-gray-250 dark:border-neutral-700 bg-transparent rounded text-xs text-gray-800 dark:text-gray-200 disabled:opacity-75 disabled:cursor-not-allowed"
                                            >
                                              {(["대표", "이사", "지점장", "부장", "차장", "과장", "대리", "사원"] as RankType[]).map(rk => {
                                                const isMasterUser = appUser?.role === 'master';
                                                const targetWeight = RankWeight[rk];
                                                // 본인보다 낮은 가중치만 노출 (대표는 무제한 노출, 그리고 대상의 현재 직급은 보존용 노출)
                                                if (isMasterUser || myRankWeight > targetWeight || member.rank === rk) {
                                                  return <option key={rk} value={rk}>{rk}</option>;
                                                }
                                                return null;
                                              })}
                                            </select>
                                        </td>
                                        <td className="px-4 py-3 text-center">
                                          <select
                                            disabled={!canManageMember}
                                            value={member.work_type || '근무자'}
                                            onChange={e => handleWorkTypeChange(member, e.target.value as WorkType)}
                                            className="px-2 py-1 border border-gray-250 dark:border-neutral-700 bg-transparent rounded text-xs text-gray-800 dark:text-gray-200 disabled:opacity-75 disabled:cursor-not-allowed"
                                          >
                                            <option value="근무자">근무자</option>
                                            <option value="알바">알바</option>
                                            <option value="프리랜서">프리랜서</option>
                                            <option value="퇴직자">퇴직자</option>
                                          </select>
                                        </td>
                                        <td className="px-4 py-3 text-center">
                                          <button
                                            disabled={!canManageMember}
                                            onClick={() => handleToggleApprove(member)}
                                            className={`px-2 py-1 rounded text-xs font-bold transition disabled:opacity-75 disabled:cursor-not-allowed ${
                                              member.is_approved 
                                                ? 'bg-green-50 dark:bg-green-950/30 text-green-700 dark:text-green-400' 
                                                : 'bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 animate-pulse'
                                            }`}
                                          >
                                            {member.is_approved ? '승인됨' : '대기중'}
                                          </button>
                                        </td>
                                        <td className="px-4 py-3 text-center">
                                          <span className={`text-xs font-bold ${member.marketing_consent ? 'text-blue-600 dark:text-blue-400' : 'text-gray-400'}`}>
                                            {member.marketing_consent ? '동의' : '미동의'}
                                          </span>
                                        </td>
                                        <td className="px-4 py-3 text-center">
                                          <div className="flex gap-1 justify-center items-center flex-nowrap whitespace-nowrap">
                                            {/* 가입 승인 대기자 승인 버튼 */}
                                            {!member.is_approved && canManageMember && (
                                              <button
                                                onClick={() => handleApproveStaff(member.uid, member.user_name)}
                                                className="px-2 py-1 bg-green-600 hover:bg-green-700 text-white rounded text-xs font-bold transition shrink-0 whitespace-nowrap"
                                              >
                                                승인
                                              </button>
                                            )}
                                            {/* 상세 메뉴별 CRUD 권한 카드 설정 */}
                                            {canManageMember && (
                                              <button
                                                onClick={() => {
                                                  setSelectedPermissionsUser(member);
                                                  setCustomPermissions(member.custom_permissions || {});
                                                }}
                                                className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 dark:bg-neutral-800 dark:hover:bg-neutral-750 text-indigo-600 dark:text-indigo-300 rounded text-xs font-bold transition flex items-center gap-0.5 border border-indigo-100 dark:border-neutral-700 shrink-0 whitespace-nowrap"
                                              >
                                                <Settings2 className="w-3 h-3 shrink-0" /> 권한
                                              </button>
                                            )}
                                            {/* 지점 이동 요청 발령 버튼 */}
                                            {isDirectorOrAbove && !isMe && (
                                              <button
                                                onClick={() => setShowTransferModal(member)}
                                                className="px-2 py-1 bg-gray-50 hover:bg-gray-100 dark:bg-neutral-800 dark:hover:bg-neutral-750 text-gray-600 dark:text-gray-300 rounded text-xs font-bold transition flex items-center gap-0.5 border border-gray-200 dark:border-neutral-700 shrink-0 whitespace-nowrap"
                                              >
                                                <Building2 className="w-3 h-3 shrink-0" /> 발령
                                              </button>
                                            )}
                                            {/* SAR 개인정보 열람 및 4A 면담 버튼 */}
                                            {canManageMember && (
                                              <>
                                                <button
                                                  onClick={() => setSarMember(member)}
                                                  className="px-1.5 py-1 bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400 rounded text-xs font-bold transition border border-emerald-200 dark:border-emerald-800 shrink-0"
                                                  title="개인정보 제35조 열람 요구 패키지"
                                                >
                                                  <ShieldCheck className="w-3 h-3 shrink-0" />
                                                </button>
                                                <button
                                                  onClick={() => setFeedbackMember(member)}
                                                  className="px-1.5 py-1 bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/30 text-blue-600 dark:text-blue-400 rounded text-xs font-bold transition border border-blue-200 dark:border-blue-800 shrink-0"
                                                  title="이직 예방 4A 면담 기록"
                                                >
                                                  <MessageSquareQuote className="w-3 h-3 shrink-0" />
                                                </button>
                                              </>
                                            )}
                                            {/* 직원 권한 해제/삭제 */}
                                            {canManageMember && (
                                              <button
                                                onClick={() => handleRevokeStaff(member.uid, member.user_name)}
                                                className="p-1 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-lg transition shrink-0"
                                                title="권한 해제"
                                              >
                                                <Trash2 className="w-4 h-4 shrink-0" />
                                              </button>
                                            )}
                                          </div>
                                        </td>
                                      </tr>
                                    );
                                  })}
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

      {/* 권한 상세 모달 */}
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
