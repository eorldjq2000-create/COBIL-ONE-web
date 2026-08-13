"use client";

import React, { useState, useEffect } from "react";
import { collection, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";
import { StaffUser } from "@/hooks/useStaffManagement";
import { RankWeight } from "@/constants/rankWeight";
import {
  Users,
  Plus,
  Edit2,
  Trash2,
  UserCheck,
  Building,
  Loader2,
  ChevronRight,
  ArrowLeft,
  Check,
  ShieldCheck,
} from "lucide-react";
import { toast } from "sonner";

// 5개 모듈 정의 (RankPermissionMatrix와 한글 라벨 통일)
const MODULE_OPTIONS = [
  { key: "canWriteFinance", label: "재무/회계" },
  { key: "canWriteSales", label: "영업/수주" },
  { key: "canWriteProduction", label: "생산/MES" },
  { key: "canManageWarehouse", label: "창고/재고" },
  { key: "canApproveOrders", label: "결재 승인" },
] as const;

export interface Department {
  id: string;
  dept_name: string;
  branch: string;
  head_uid: string | null;
  executive_uid?: string | null;
  member_uids: string[];
  allowed_modules?: string[];
  created_by?: string;
  created_at?: string;
}

interface DepartmentManagementSectionProps {
  canManage: boolean;
  companyBranches: string[];
  staff: StaffUser[];
  appUser: any;
}

export default function DepartmentManagementSection({
  canManage,
  companyBranches,
  staff,
  appUser,
}: DepartmentManagementSectionProps) {
  const { t } = useLanguage();
  const apiFetch = useApiClient();

  const [departments, setDepartments] = useState<Department[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // 모달 / 뷰 상태
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingDept, setEditingDept] = useState<Department | null>(null);
  const [selectedDeptForMembers, setSelectedDeptForMembers] = useState<Department | null>(null);

  // 폼 입력 상태
  const [formBranch, setFormBranch] = useState<string>("");
  const [formDeptName, setFormDeptName] = useState<string>("");
  const [formHeadUid, setFormHeadUid] = useState<string>("");
  const [formExecutiveUid, setFormExecutiveUid] = useState<string>("");
  const [formAllowedModules, setFormAllowedModules] = useState<string[]>([]);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // 멤버 관리 전용 선택 목록
  const [selectedMemberUids, setSelectedMemberUids] = useState<string[]>([]);

  const company_code = appUser?.company_code;
  const userRankWeight = RankWeight[appUser?.rank || "사원"] ?? 0;
  const isBranchManager = userRankWeight === RankWeight["지점장"];
  const isDirectorOrAbove = userRankWeight >= RankWeight["이사"] || appUser?.role === "master";

  // Firestore 실시간 구독
  useEffect(() => {
    if (!company_code) return;
    setIsLoading(true);

    const deptsRef = collection(db, "Companies", company_code, "Departments");
    const unsubscribe = onSnapshot(
      deptsRef,
      (snapshot) => {
        const deptList: Department[] = snapshot.docs.map((doc) => ({
          id: doc.id,
          dept_name: doc.data().dept_name || "",
          branch: doc.data().branch || "",
          head_uid: doc.data().head_uid || null,
          executive_uid: doc.data().executive_uid || null,
          member_uids: doc.data().member_uids || [],
          allowed_modules: doc.data().allowed_modules || [],
          created_by: doc.data().created_by,
          created_at: doc.data().created_at,
        }));
        setDepartments(deptList);
        setIsLoading(false);
      },
      (err) => {
        console.error("Department snapshot error:", err);
        setIsLoading(false);
      }
    );

    return () => unsubscribe();
  }, [company_code]);

  // 권한 및 사용자 지점에 따라 표시 부서 필터링
  const displayedDepartments = departments.filter((dept) => {
    if (isDirectorOrAbove) return true;
    if (isBranchManager) return dept.branch === appUser?.branch;
    return true; // 기본 보기
  });

  // 지점별 부서 그룹핑 (이사 이상용 / 전체 렌더링용)
  const branchesForGroup = isBranchManager
    ? [appUser?.branch || "본사"]
    : Array.from(new Set([...companyBranches, ...departments.map((d) => d.branch)]));

  // 허용 모듈 체크박스 토글
  const handleToggleModule = (key: string) => {
    setFormAllowedModules((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  // 신규 부서 등록 폼 오픈
  const handleOpenCreateModal = () => {
    setFormBranch(isBranchManager ? appUser?.branch || "본사" : companyBranches[0] || "본사");
    setFormDeptName("");
    setFormHeadUid("");
    setFormExecutiveUid("");
    setFormAllowedModules([]);
    setShowCreateModal(true);
  };

  // 신규 부서 생성 API 호출
  const handleCreateDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formDeptName.trim()) {
      toast.error(t("부서명을 입력하세요."));
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await apiFetch("/api/hr/departments", {
        method: "POST",
        body: JSON.stringify({
          action: "CREATE",
          dept_name: formDeptName,
          branch: formBranch,
          head_uid: formHeadUid || null,
          executive_uid: formExecutiveUid || null,
          allowed_modules: formAllowedModules,
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "부서 생성 실패");
      }

      toast.success(t("부서가 성공적으로 생성되었습니다."));
      setShowCreateModal(false);
    } catch (err: any) {
      toast.error(err.message || t("오류가 발생했습니다."));
    } finally {
      setIsSubmitting(false);
    }
  };

  // 부서 수정 폼 오픈
  const handleOpenEditModal = (dept: Department) => {
    setEditingDept(dept);
    setFormDeptName(dept.dept_name);
    setFormHeadUid(dept.head_uid || "");
    setFormExecutiveUid(dept.executive_uid || "");
    setFormAllowedModules(dept.allowed_modules || []);
  };

  // 부서 수정 API 호출
  const handleUpdateDepartment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDept) return;
    if (!formDeptName.trim()) {
      toast.error(t("부서명을 입력하세요."));
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await apiFetch("/api/hr/departments", {
        method: "POST",
        body: JSON.stringify({
          action: "UPDATE",
          dept_id: editingDept.id,
          dept_name: formDeptName,
          head_uid: formHeadUid || null,
          executive_uid: formExecutiveUid || null,
          allowed_modules: formAllowedModules,
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "부서 수정 실패");
      }

      toast.success(t("부서 정보가 수정되었습니다."));
      setEditingDept(null);
    } catch (err: any) {
      toast.error(err.message || t("오류가 발생했습니다."));
    } finally {
      setIsSubmitting(false);
    }
  };

  // 부서 삭제 API 호출
  const handleDeleteDepartment = async (dept: Department) => {
    if (!confirm(t(`'${dept.dept_name}' 부서를 정말 삭제하시겠습니까? 소속 직원들의 부서 지정도 함께 해제됩니다.`))) {
      return;
    }
    try {
      const res = await apiFetch("/api/hr/departments", {
        method: "POST",
        body: JSON.stringify({
          action: "DELETE",
          dept_id: dept.id,
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "부서 삭제 실패");
      }

      toast.success(t("부서가 삭제되었습니다."));
    } catch (err: any) {
      toast.error(err.message || t("오류가 발생했습니다."));
    }
  };

  // 멤버 관리 화면 열기
  const handleOpenMemberAssign = (dept: Department) => {
    setSelectedDeptForMembers(dept);
    setSelectedMemberUids(dept.member_uids || []);
  };

  // 멤버 지정 체크박스 토글
  const handleToggleMember = (uid: string) => {
    setSelectedMemberUids((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  // 멤버 배정 저장 API 호출
  const handleSaveMembers = async () => {
    if (!selectedDeptForMembers) return;
    setIsSubmitting(true);
    try {
      const res = await apiFetch("/api/hr/departments", {
        method: "POST",
        body: JSON.stringify({
          action: "ASSIGN_MEMBERS",
          dept_id: selectedDeptForMembers.id,
          member_uids: selectedMemberUids,
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || "멤버 배정 실패");
      }

      toast.success(t("부서 멤버 배정이 저장되었습니다."));
      setSelectedDeptForMembers(null);
    } catch (err: any) {
      toast.error(err.message || t("오류가 발생했습니다."));
    } finally {
      setIsSubmitting(false);
    }
  };

  // 직원 찾기 헬퍼
  const getStaffName = (uid: string | null) => {
    if (!uid) return t("미지정");
    const found = staff.find((s) => s.uid === uid);
    return found ? `${found.user_name} (${found.rank || "사원"})` : t("알 수 없음");
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8 text-neutral-400 gap-2">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span className="text-sm">{t("부서 정보 로딩 중...")}</span>
      </div>
    );
  }

  // 화면 B: 멤버 관리 화면일 때
  if (selectedDeptForMembers) {
    const branchStaff = staff.filter(
      (s) => (s.branch || "본사") === (selectedDeptForMembers.branch || "본사")
    );

    return (
      <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden bg-white dark:bg-neutral-900 p-5 space-y-4">
        <div className="flex items-center justify-between border-b dark:border-neutral-800 pb-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSelectedDeptForMembers(null)}
              className="p-1.5 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors"
            >
              <ArrowLeft className="w-4 h-4 text-neutral-600 dark:text-neutral-300" />
            </button>
            <div>
              <h4 className="font-extrabold text-neutral-800 dark:text-neutral-100 text-base">
                {selectedDeptForMembers.dept_name} — {t("소속 멤버 배정")}
              </h4>
              <p className="text-xs text-neutral-400">
                {selectedDeptForMembers.branch} {t("지점 소속 임직원 중 부서원을 선택하세요 (다중 소속 가능).")}
              </p>
            </div>
          </div>
          <button
            onClick={handleSaveMembers}
            disabled={isSubmitting}
            className="flex items-center gap-1.5 px-4 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg transition-colors shadow-sm"
          >
            {isSubmitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
            {isSubmitting ? t("저장 중...") : t("멤버 배정 저장")}
          </button>
        </div>

        {branchStaff.length === 0 ? (
          <div className="py-8 text-center text-xs text-neutral-400">
            {t("해당 지점에 등록된 임직원이 없습니다.")}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 pt-2">
            {branchStaff.map((member) => {
              const isChecked = selectedMemberUids.includes(member.uid);
              const userDepts = departments.filter((d) => d.member_uids.includes(member.uid));
              const otherDepts = userDepts.filter((d) => d.id !== selectedDeptForMembers.id);
              const totalDeptCount = userDepts.length;

              return (
                <div
                  key={member.uid}
                  onClick={() => handleToggleMember(member.uid)}
                  className={`p-3 rounded-lg border text-xs cursor-pointer transition-all flex items-center justify-between ${
                    isChecked
                      ? "border-indigo-500 bg-indigo-50/50 dark:bg-indigo-950/30 dark:border-indigo-500"
                      : "border-neutral-200 dark:border-neutral-800 hover:border-neutral-300 dark:hover:border-neutral-700 bg-white dark:bg-neutral-900"
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="font-bold text-neutral-800 dark:text-neutral-200 flex items-center gap-1.5">
                      <span>{member.user_name}</span>
                      <span className="text-[10px] px-1.5 py-0.5 bg-neutral-100 dark:bg-neutral-800 text-neutral-500 rounded font-normal">
                        {member.rank || "사원"}
                      </span>
                    </div>
                    <p className="text-[11px] text-neutral-400">{member.email}</p>
                    {totalDeptCount > 0 && (
                      <p className="text-[10px] text-indigo-600 dark:text-indigo-400 font-medium">
                        * {t("이미")} {totalDeptCount}{t("개 부서 소속 중")}
                        {otherDepts.length > 0 && ` (${otherDepts.map((d) => d.dept_name).join(", ")})`}
                      </p>
                    )}
                  </div>
                  <input
                    type="checkbox"
                    checked={isChecked}
                    onChange={() => {}}
                    className="w-4 h-4 text-indigo-600 rounded border-neutral-300 focus:ring-indigo-500"
                  />
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  // 화면 A: 메인 부서 목록 화면
  return (
    <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden bg-white dark:bg-neutral-900">
      {/* 섹션 헤더 */}
      <div className="flex items-center justify-between px-5 py-4 bg-neutral-50 dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800">
        <div className="flex items-center gap-2">
          <Building className="w-4 h-4 text-indigo-500" />
          <span className="font-bold text-sm text-neutral-900 dark:text-white">
            {t("조직 부서/팀 관리")}
          </span>
          <span className="px-2 py-0.5 text-[10px] font-bold bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded-full border border-indigo-100 dark:border-indigo-800">
            {displayedDepartments.length} {t("개 부서")}
          </span>
        </div>

        {canManage && (
          <button
            onClick={handleOpenCreateModal}
            className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg transition-colors shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            {t("새 부서 만들기")}
          </button>
        )}
      </div>

      {/* 부서 카드 그리드 (지점별 그룹) */}
      <div className="p-5 space-y-6">
        {branchesForGroup.map((branchName) => {
          const branchDepts = displayedDepartments.filter((d) => d.branch === branchName);
          if (branchDepts.length === 0 && !isDirectorOrAbove) return null;

          return (
            <div key={branchName} className="space-y-3">
              <h4 className="text-xs font-extrabold text-neutral-500 dark:text-neutral-400 flex items-center gap-1.5 uppercase tracking-wider">
                <span className="w-2 h-2 rounded-full bg-indigo-500"></span>
                {branchName} {t("지점")}
              </h4>

              {branchDepts.length === 0 ? (
                <div className="py-4 px-4 border border-dashed border-neutral-200 dark:border-neutral-800 rounded-lg text-xs text-neutral-400 text-center">
                  {t("등록된 부서가 없습니다.")}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {branchDepts.map((dept) => (
                    <div
                      key={dept.id}
                      className="border border-neutral-200 dark:border-neutral-800 rounded-xl p-4 bg-white dark:bg-neutral-900 shadow-sm hover:border-indigo-200 dark:hover:border-indigo-800 transition-all space-y-3 flex flex-col justify-between"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <h5 className="font-extrabold text-sm text-neutral-800 dark:text-neutral-100 flex items-center gap-1.5">
                            {dept.dept_name}
                          </h5>
                          <span className="text-[10px] px-2 py-0.5 bg-neutral-100 dark:bg-neutral-800 text-neutral-500 rounded font-medium">
                            {dept.branch}
                          </span>
                        </div>

                        <div className="text-xs space-y-1 text-neutral-500 dark:text-neutral-400 pt-1">
                          <div className="flex items-center gap-1.5">
                            <UserCheck className="w-3.5 h-3.5 text-indigo-500" />
                            <span>
                              {t("부서장")}: <strong className="text-neutral-700 dark:text-neutral-300 font-semibold">{getStaffName(dept.head_uid)}</strong>
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <ShieldCheck className="w-3.5 h-3.5 text-purple-500" />
                            <span>
                              {t("담당 임원")}: <strong className="text-neutral-700 dark:text-neutral-300 font-semibold">{dept.executive_uid ? getStaffName(dept.executive_uid) : t("미지정 (동적 판정)")}</strong>
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Users className="w-3.5 h-3.5 text-neutral-400" />
                            <span>
                              {t("소속 인원")}: <strong className="text-neutral-700 dark:text-neutral-300 font-semibold">{dept.member_uids.length}</strong>{t("명")}
                            </span>
                          </div>
                          <div className="pt-1 flex flex-wrap gap-1 items-center">
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 inline shrink-0" />
                            <span className="text-[10px] text-neutral-400">{t("허용 모듈")}:</span>
                            {(!dept.allowed_modules || dept.allowed_modules.length === 0) ? (
                              <span className="text-[10px] text-neutral-400 italic">{t("없음")}</span>
                            ) : (
                              dept.allowed_modules.map((mKey) => {
                                const mod = MODULE_OPTIONS.find((m) => m.key === mKey);
                                return (
                                  <span
                                    key={mKey}
                                    className="text-[10px] px-1.5 py-0.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 rounded font-medium border border-emerald-200 dark:border-emerald-800"
                                  >
                                    {mod ? t(mod.label) : mKey}
                                  </span>
                                );
                              })
                            )}
                          </div>
                        </div>
                      </div>

                      {/* 하단 액션 버튼 */}
                      <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800 flex items-center justify-between gap-2">
                        <button
                          onClick={() => handleOpenMemberAssign(dept)}
                          className="flex items-center gap-1 text-xs font-bold text-indigo-600 dark:text-indigo-400 hover:underline"
                        >
                          <span>{t("멤버 관리")}</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>

                        {canManage && (
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => handleOpenEditModal(dept)}
                              className="p-1 text-neutral-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                              title={t("부서 정보 수정")}
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDeleteDepartment(dept)}
                              className="p-1 text-neutral-400 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                              title={t("부서 삭제")}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* 모달 1: 신규 부서 작성 */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 w-full max-w-md space-y-4 shadow-xl">
            <h3 className="font-extrabold text-base text-neutral-900 dark:text-white">
              {t("새 부서 만들기")}
            </h3>

            <form onSubmit={handleCreateDepartment} className="space-y-4">
              {/* 지점 선택 */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-neutral-600 dark:text-neutral-400">
                  {t("소속 지점")}
                </label>
                {isBranchManager ? (
                  <input
                    type="text"
                    disabled
                    value={appUser?.branch || "본사"}
                    className="w-full text-xs p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-100 dark:bg-neutral-800 text-neutral-500 font-bold"
                  />
                ) : (
                  <select
                    value={formBranch}
                    onChange={(e) => setFormBranch(e.target.value)}
                    className="w-full text-xs p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 font-medium"
                  >
                    {companyBranches.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* 부서명 */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-neutral-600 dark:text-neutral-400">
                  {t("부서/팀 명칭")}
                </label>
                <input
                  type="text"
                  required
                  placeholder={t("예: 영업1팀, 개발팀, 인사재무팀")}
                  value={formDeptName}
                  onChange={(e) => setFormDeptName(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 font-medium focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              {/* 부서장 선택 (그 지점 직원들 중 선택) */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-neutral-600 dark:text-neutral-400">
                  {t("부서장 지정 (선택)")}
                </label>
                <select
                  value={formHeadUid}
                  onChange={(e) => setFormHeadUid(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 font-medium"
                >
                  <option value="">-- {t("부서장 미지정")} --</option>
                  {staff
                    .filter((s) => (s.branch || "본사") === formBranch)
                    .map((s) => (
                      <option key={s.uid} value={s.uid}>
                        {s.user_name} ({s.rank || "사원"})
                      </option>
                    ))}
                </select>
              </div>

              {/* 담당 임원 선택 */}
              <div className="space-y-1">
                <label className="text-xs font-bold text-neutral-600 dark:text-neutral-400">
                  {t("담당 임원 지정 (선택)")}
                </label>
                <select
                  value={formExecutiveUid}
                  onChange={(e) => setFormExecutiveUid(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 font-medium"
                >
                  <option value="">-- {t("미지정 (지점장/이사 이상 동적 판정)")} --</option>
                  {staff
                    .filter((s) => (s.branch || "본사") === formBranch)
                    .map((s) => (
                      <option key={s.uid} value={s.uid}>
                        {s.user_name} ({s.rank || "사원"})
                      </option>
                    ))}
                </select>
              </div>

              {/* 허용 모듈 설정 5개 */}
              <div className="space-y-1.5 pt-1">
                <label className="text-xs font-bold text-neutral-600 dark:text-neutral-400 block">
                  {t("부서 허용 모듈 (쓰기 권한 근거)")}
                </label>
                <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/50">
                  {MODULE_OPTIONS.map((m) => {
                    const isChecked = formAllowedModules.includes(m.key);
                    return (
                      <label key={m.key} className="flex items-center gap-2 text-xs cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleModule(m.key)}
                          className="w-4 h-4 text-indigo-600 rounded border-neutral-300 focus:ring-indigo-500"
                        />
                        <span className="font-medium text-neutral-700 dark:text-neutral-300">{t(m.label)}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-3.5 py-2 text-xs font-bold text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors"
                >
                  {t("취소")}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg transition-colors flex items-center gap-1.5"
                >
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {t("생성하기")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 모달 2: 부서 정보 수정 */}
      {editingDept && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 w-full max-w-md space-y-4 shadow-xl">
            <h3 className="font-extrabold text-base text-neutral-900 dark:text-white">
              {t("부서 정보 수정")}
            </h3>

            <form onSubmit={handleUpdateDepartment} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-neutral-600 dark:text-neutral-400">
                  {t("부서/팀 명칭")}
                </label>
                <input
                  type="text"
                  required
                  value={formDeptName}
                  onChange={(e) => setFormDeptName(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 font-medium focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-neutral-600 dark:text-neutral-400">
                  {t("부서장 변경")}
                </label>
                <select
                  value={formHeadUid}
                  onChange={(e) => setFormHeadUid(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 font-medium"
                >
                  <option value="">-- {t("부서장 미지정")} --</option>
                  {staff
                    .filter((s) => (s.branch || "본사") === editingDept.branch)
                    .map((s) => (
                      <option key={s.uid} value={s.uid}>
                        {s.user_name} ({s.rank || "사원"})
                      </option>
                    ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-bold text-neutral-600 dark:text-neutral-400">
                  {t("담당 임원 변경")}
                </label>
                <select
                  value={formExecutiveUid}
                  onChange={(e) => setFormExecutiveUid(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 font-medium"
                >
                  <option value="">-- {t("미지정 (지점장/이사 이상 동적 판정)")} --</option>
                  {staff
                    .filter((s) => (s.branch || "본사") === editingDept.branch)
                    .map((s) => (
                      <option key={s.uid} value={s.uid}>
                        {s.user_name} ({s.rank || "사원"})
                      </option>
                    ))}
                </select>
              </div>

              {/* 허용 모듈 설정 5개 */}
              <div className="space-y-1.5 pt-1">
                <label className="text-xs font-bold text-neutral-600 dark:text-neutral-400 block">
                  {t("부서 허용 모듈 (쓰기 권한 근거)")}
                </label>
                <div className="grid grid-cols-2 gap-2 p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-neutral-50/50 dark:bg-neutral-900/50">
                  {MODULE_OPTIONS.map((m) => {
                    const isChecked = formAllowedModules.includes(m.key);
                    return (
                      <label key={m.key} className="flex items-center gap-2 text-xs cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleModule(m.key)}
                          className="w-4 h-4 text-indigo-600 rounded border-neutral-300 focus:ring-indigo-500"
                        />
                        <span className="font-medium text-neutral-700 dark:text-neutral-300">{t(m.label)}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingDept(null)}
                  className="px-3.5 py-2 text-xs font-bold text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors"
                >
                  {t("취소")}
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs font-bold bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg transition-colors flex items-center gap-1.5"
                >
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {t("수정 완료")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

