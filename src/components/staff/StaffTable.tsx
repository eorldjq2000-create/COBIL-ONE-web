"use client"

import React, { useState } from "react"
import { StaffUser, WorkType } from "@/hooks/useStaffManagement"
import { RankWeight, RankType } from "@/contexts/AuthContext"
import { Settings2, Trash2, ShieldCheck, MessageSquareQuote, Eye } from "lucide-react"
import { EffectivePermissionModal } from "./EffectivePermissionModal"

interface StaffTableProps {
  staff: StaffUser[]
  myRankWeight: number
  isMasterUser: boolean
  isManagerOrAbove: boolean
  isDirectorOrAbove: boolean
  handleToggleApprove: (user: StaffUser) => void
  handleWorkTypeChange: (user: StaffUser, type: WorkType) => void
  handleRankChange: (user: StaffUser, rank: string) => void
  handleEmployeeIdChange?: (user: StaffUser, employee_id: string) => void
  handleBranchChange: (user: StaffUser, branch: string) => void
  handleRevokeStaff: (uid: string, name: string) => void
  setSelectedPermissionsUser: (user: StaffUser) => void
  setSarMember: (user: StaffUser) => void
  setFeedbackMember: (user: StaffUser) => void
  companyBranches: string[]
  canManageEmployeeId?: boolean
}

export function StaffTable({
  staff,
  myRankWeight,
  isMasterUser,
  isManagerOrAbove,
  isDirectorOrAbove,
  handleToggleApprove,
  handleWorkTypeChange,
  handleRankChange,
  handleEmployeeIdChange,
  handleBranchChange,
  handleRevokeStaff,
  setSelectedPermissionsUser,
  setSarMember,
  setFeedbackMember,
  companyBranches,
  canManageEmployeeId = false
}: StaffTableProps) {
  const [effectiveUser, setEffectiveUser] = useState<StaffUser | null>(null)
  const [editingEmpIdUid, setEditingEmpIdUid] = useState<string | null>(null)
  const [empIdInput, setEmpIdInput] = useState<string>("")
  const activeBranches = companyBranches.includes('본사') ? companyBranches : ['본사', ...companyBranches]
  const workTypes: WorkType[] = ['근무자', '알바', '프리랜서', '퇴직자']

  return (
    <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm whitespace-nowrap">
          <thead className="bg-gray-50 dark:bg-neutral-800/50 border-b border-gray-200 dark:border-neutral-800 text-xs font-bold text-gray-500 uppercase tracking-wider">
            <tr>
              <th className="py-3.5 px-4">이름</th>
              <th className="py-3.5 px-4">사번</th>
              <th className="py-3.5 px-4">이메일</th>
              <th className="py-3.5 px-4">지점</th>
              <th className="py-3.5 px-4">직급</th>
              <th className="py-3.5 px-4">근무 형태</th>
              <th className="py-3.5 px-4 text-center">승인 상태</th>
              <th className="py-3.5 px-4 text-right">관리</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
            {staff.length === 0 ? (
              <tr>
                <td colSpan={7} className="py-8 text-center text-gray-400">
                  등록된 구성원이 없습니다.
                </td>
              </tr>
            ) : (
              staff.map((user) => {
                const targetWeight = RankWeight[user.rank || "사원"] || 1
                const isTargetHigherOrEqual = !isMasterUser && myRankWeight <= targetWeight

                return (
                  <tr key={user.uid} className="hover:bg-gray-50/50 dark:hover:bg-neutral-800/30 transition-colors">
                    <td className="py-3 px-4 font-bold text-gray-900 dark:text-white flex items-center gap-2">
                      <span>{user.user_name}</span>
                      {user.role === 'master' && (
                        <span className="px-1.5 py-0.5 bg-amber-100 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 text-[10px] font-extrabold rounded">
                          대표
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {(() => {
                        const canEdit = (canManageEmployeeId || isDirectorOrAbove) && !isTargetHigherOrEqual;
                        if (editingEmpIdUid === user.uid) {
                          return (
                            <input
                              type="text"
                              value={empIdInput}
                              onChange={(e) => setEmpIdInput(e.target.value)}
                              onBlur={() => {
                                if (empIdInput !== (user.employee_id || "")) {
                                  handleEmployeeIdChange?.(user, empIdInput);
                                }
                                setEditingEmpIdUid(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  if (empIdInput !== (user.employee_id || "")) {
                                    handleEmployeeIdChange?.(user, empIdInput);
                                  }
                                  setEditingEmpIdUid(null);
                                } else if (e.key === 'Escape') {
                                  setEditingEmpIdUid(null);
                                }
                              }}
                              autoFocus
                              placeholder="사번 입력"
                              className="w-24 bg-white dark:bg-neutral-800 border border-indigo-500 rounded px-2 py-0.5 text-xs font-mono outline-none"
                            />
                          );
                        }
                        if (canEdit) {
                          return (
                            <button
                              onClick={() => {
                                setEditingEmpIdUid(user.uid);
                                setEmpIdInput(user.employee_id || "");
                              }}
                              className="text-xs font-mono px-2 py-1 rounded hover:bg-gray-100 dark:hover:bg-neutral-800 text-gray-700 dark:text-gray-300 border border-transparent hover:border-gray-200 dark:hover:border-neutral-700"
                              title="클릭하여 사번 수정"
                            >
                              {user.employee_id || <span className="text-gray-400 font-sans italic">사번 미지정</span>}
                            </button>
                          );
                        }
                        return (
                          <span className="text-xs font-mono text-gray-600 dark:text-gray-400">
                            {user.employee_id || "-"}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="py-3 px-4 text-gray-500 font-mono text-xs">{user.email}</td>
                    <td className="py-3 px-4">
                      {isDirectorOrAbove && !isTargetHigherOrEqual ? (
                        <select
                          value={user.branch || '본사'}
                          onChange={(e) => handleBranchChange(user, e.target.value)}
                          className="bg-gray-50 dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 text-xs font-semibold rounded-lg px-2 py-1 outline-none cursor-pointer"
                        >
                          {activeBranches.map((b) => (
                            <option key={b} value={b}>{b}</option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs font-semibold text-gray-600 dark:text-gray-400">
                          {user.branch || '본사'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      {(() => {
                        const isRestrictedWorkType = ['퇴직자', '프리랜서', '알바'].includes(user.work_type || '');
                        if (isRestrictedWorkType) {
                          return (
                            <span className="text-xs font-semibold text-gray-400 cursor-not-allowed" title="퇴직자/프리랜서/알바는 직급이 사원으로 고정됩니다.">
                              사원
                            </span>
                          );
                        }
                        if (isManagerOrAbove && !isTargetHigherOrEqual) {
                          return (
                            <select
                              value={user.rank || '사원'}
                              onChange={(e) => handleRankChange(user, e.target.value)}
                              className="bg-gray-50 dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 text-xs font-semibold rounded-lg px-2 py-1 outline-none cursor-pointer"
                            >
                              <option value="사원">사원</option>
                              <option value="주임">주임</option>
                              <option value="대리">대리</option>
                              <option value="과장">과장</option>
                              <option value="차장">차장</option>
                              <option value="부장">부장</option>
                              <option value="지점장">지점장</option>
                              <option value="이사">이사</option>
                              <option value="대표">대표</option>
                            </select>
                          );
                        }
                        return (
                          <span className="text-xs font-semibold text-gray-600 dark:text-gray-400">
                            {user.rank || '사원'}
                          </span>
                        );
                      })()}
                    </td>
                    <td className="py-3 px-4">
                      {isManagerOrAbove && !isTargetHigherOrEqual ? (
                        <select
                          value={user.work_type || '근무자'}
                          onChange={(e) => handleWorkTypeChange(user, e.target.value as WorkType)}
                          className="bg-gray-50 dark:bg-neutral-800 border border-gray-200 dark:border-neutral-700 text-xs font-semibold rounded-lg px-2 py-1 outline-none cursor-pointer"
                        >
                          {workTypes.map((wt) => (
                            <option key={wt} value={wt}>{wt}</option>
                          ))}
                        </select>
                      ) : (
                        <span className="text-xs font-semibold text-gray-600 dark:text-gray-400">
                          {user.work_type || '근무자'}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-center">
                      {isManagerOrAbove && !isTargetHigherOrEqual ? (
                        <button
                          onClick={() => handleToggleApprove(user)}
                          className={`px-2.5 py-1 text-xs font-bold rounded-full transition-colors ${
                            user.is_approved
                              ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400 hover:bg-emerald-100"
                              : "bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400 hover:bg-amber-100"
                          }`}
                        >
                          {user.is_approved ? "승인됨" : "대기중"}
                        </button>
                      ) : (
                        <span className={`px-2.5 py-1 text-xs font-bold rounded-full ${
                          user.is_approved
                            ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400"
                            : "bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400"
                        }`}>
                          {user.is_approved ? "승인됨" : "대기중"}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        {isManagerOrAbove && (
                          <>
                            <button
                              onClick={() => setSarMember(user)}
                              className="p-1.5 text-xs text-indigo-600 hover:bg-indigo-50 dark:hover:bg-neutral-800 rounded-lg transition-colors flex items-center gap-1 font-bold"
                              title="SAR 역량 분석"
                            >
                              <ShieldCheck className="w-4 h-4" /> SAR
                            </button>
                            <button
                              onClick={() => setFeedbackMember(user)}
                              className="p-1.5 text-xs text-purple-600 hover:bg-purple-50 dark:hover:bg-neutral-800 rounded-lg transition-colors flex items-center gap-1 font-bold"
                              title="4A 피드백 작성"
                            >
                              <MessageSquareQuote className="w-4 h-4" /> 4A
                            </button>
                          </>
                        )}
                        {isDirectorOrAbove && !isTargetHigherOrEqual && (
                          <button
                            onClick={() => setEffectiveUser(user)}
                            className="p-1.5 text-xs text-emerald-600 hover:bg-emerald-50 dark:hover:bg-neutral-800 rounded-lg transition-colors flex items-center gap-1 font-semibold"
                            title="실효 권한 보기"
                          >
                            <Eye className="w-4 h-4" /> 실효권한
                          </button>
                        )}
                        {isDirectorOrAbove && !isTargetHigherOrEqual && (
                          <button
                            onClick={() => setSelectedPermissionsUser(user)}
                            className="p-1.5 text-xs text-gray-500 hover:bg-gray-100 dark:hover:bg-neutral-800 rounded-lg transition-colors flex items-center gap-1 font-semibold"
                            title="커스텀 권한 설정"
                          >
                            <Settings2 className="w-4 h-4" /> 권한
                          </button>
                        )}
                        {isDirectorOrAbove && !isTargetHigherOrEqual && user.role !== 'master' && (
                          <button
                            onClick={() => handleRevokeStaff(user.uid, user.user_name)}
                            className="p-1.5 text-gray-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-lg transition-colors"
                            title="퇴사 / 접근 차단"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      <EffectivePermissionModal
        user={effectiveUser}
        onClose={() => setEffectiveUser(null)}
      />
    </div>
  )
}
