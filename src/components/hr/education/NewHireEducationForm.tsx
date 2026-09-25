"use client";

import React, { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { kstDateStringAfterDays } from "@/lib/kst";
import { UserPlus, Calendar, CheckCircle2, AlertCircle } from "lucide-react";

interface NewHireEducationFormProps {
  employees: Array<{ id: string; name: string }>;
  onRegister: (payload: { employeeId: string; dutyAssignmentDate: string }) => Promise<any>;
}

export default function NewHireEducationForm({ employees, onRegister }: NewHireEducationFormProps) {
  const { appUser } = useAuth();
  const { t } = useLanguage();

  const isMaster = appUser?.role === "master";
  const isAdmin = appUser?.role === "admin";
  const permissionLevel = appUser?.permission_level || 10;
  const customPermissions = (appUser?.custom_permissions || {}) as Record<string, any>;
  const hasHrPermission =
    isMaster ||
    isAdmin ||
    permissionLevel >= 80 ||
    customPermissions.canViewHR === true ||
    customPermissions.canViewAllPayroll === true;

  const [selectedEmpId, setSelectedEmpId] = useState<string>("");
  const [dutyDate, setDutyDate] = useState<string>(kstDateStringAfterDays(1));
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!hasHrPermission) {
    return null;
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEmpId) {
      setErrorMsg(t("등록할 직원을 선택해 주세요."));
      return;
    }
    if (!dutyDate) {
      setErrorMsg(t("직무 배치 예정일을 입력해 주세요."));
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      await onRegister({ employeeId: selectedEmpId, dutyAssignmentDate: dutyDate });
      setSuccessMsg(t("신입사원 안전보건교육이 성공적으로 예약 등록되었습니다."));
      setSelectedEmpId("");
    } catch (err: any) {
      setErrorMsg(err.message || t("등록 중 오류가 발생했습니다."));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200 dark:border-neutral-700 rounded-2xl p-5 space-y-4">
      <div className="flex items-center gap-2 text-sm font-bold text-neutral-900 dark:text-white">
        <UserPlus className="w-4 h-4 text-blue-600" />
        <span>{t("신입사원 채용 시 안전보건교육 등록")}</span>
      </div>
      <p className="text-xs text-neutral-500 dark:text-neutral-400">
        {t("산업안전보건법에 따라 신규 입사자는 직무 배치 전 안전보건교육을 의무 이수해야 합니다.")}
      </p>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
        <div>
          <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1">
            {t("대상 직원 선택")}
          </label>
          <select
            value={selectedEmpId}
            onChange={(e) => setSelectedEmpId(e.target.value)}
            className="w-full text-xs p-2.5 rounded-xl border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">{t("직원 선택...")}</option>
            {employees.map((emp) => (
              <option key={emp.id} value={emp.id}>
                {emp.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300 mb-1 flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 text-neutral-400" />
            {t("직무 배치 예정일")}
          </label>
          <input
            type="date"
            value={dutyDate}
            onChange={(e) => setDutyDate(e.target.value)}
            className="w-full text-xs p-2.5 rounded-xl border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="sm:col-span-2 flex items-center justify-between pt-1">
          <div className="text-xs">
            {successMsg && (
              <span className="text-emerald-600 dark:text-emerald-400 font-bold flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" /> {successMsg}
              </span>
            )}
            {errorMsg && (
              <span className="text-rose-600 dark:text-rose-400 font-bold flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5" /> {errorMsg}
              </span>
            )}
          </div>
          <button
            type="submit"
            disabled={submitting}
            className="px-4 py-2 bg-blue-600 text-white font-bold text-xs rounded-xl hover:bg-blue-700 transition disabled:opacity-50"
          >
            {submitting ? t("등록 중...") : t("신입 교육 등록")}
          </button>
        </div>
      </form>
    </div>
  );
}
