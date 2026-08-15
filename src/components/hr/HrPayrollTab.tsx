"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";
import AlbaFreePayrollModal from "./AlbaFreePayrollModal";
import { PayrollFilterBar } from "./payroll/PayrollFilterBar";
import { PayrollBranchSection } from "./payroll/PayrollBranchSection";

interface HrPayrollTabProps {
  payrolls: any[];
  loading: boolean;
  payday: string;
  setPayday: (payday: string) => void;
  payrollFilterMonth: string;
  setPayrollFilterMonth: (month: string) => void;
  branchFilter: string;
  setBranchFilter: (branch: string) => void;
  uniqueBranches: string[];
  visibleBranches: string[];
  expandedBranches: Record<string, boolean>;
  toggleBranch: (branch: string) => void;
  canViewAllPayroll: boolean;
  isDirectorOrAbove: boolean;
  allStaff?: any[];
  payrollSettings?: any;
  onSubmitPayroll?: (data: any) => Promise<void>;
  onSelectPayroll: (p: any) => void;
  onTogglePaid: (id: string, currentStatus: string) => void;
  onSavePayday: (payday: string) => void;
}

export function HrPayrollTab({
  payrolls,
  loading,
  payday,
  setPayday,
  payrollFilterMonth,
  setPayrollFilterMonth,
  branchFilter,
  setBranchFilter,
  uniqueBranches,
  visibleBranches,
  expandedBranches,
  toggleBranch,
  canViewAllPayroll,
  isDirectorOrAbove,
  allStaff = [],
  payrollSettings,
  onSubmitPayroll,
  onSelectPayroll,
  onTogglePaid,
  onSavePayday,
}: HrPayrollTabProps) {
  const { t } = useLanguage();
  const apiFetch = useApiClient();
  const [showAlbaModal, setShowAlbaModal] = React.useState(false);

  const filtered = payrolls.filter((p) => !payrollFilterMonth || p.month === payrollFilterMonth);
  const [mboGradesMap, setMboGradesMap] = React.useState<Record<string, string>>({});

  React.useEffect(() => {
    async function loadMboGrades() {
      try {
        const res = await apiFetch("/api/hr/mbo");
        if (res.ok) {
          const data = await res.json();
          const evals: any[] = data.evaluations || [];
          const map: Record<string, string> = {};
          // 최근 완료된 MBO 평가 등급 매핑
          evals
            .filter((e) => e.status === "COMPLETED" && e.employee_uid && e.grade)
            .forEach((e) => {
              map[e.employee_uid] = e.grade;
            });
          setMboGradesMap(map);
        }
      } catch (err) {
        console.error("Failed to load MBO grades for payroll reference:", err);
      }
    }
    loadMboGrades();
  }, [apiFetch]);

  return (
    <div className="space-y-4">
      <AlbaFreePayrollModal
        isOpen={showAlbaModal}
        onClose={() => setShowAlbaModal(false)}
        allStaff={allStaff}
        payrollSettings={payrollSettings}
        onSubmit={onSubmitPayroll}
      />

      {payday && new Date().getDate() === Number(payday) && (
        <div className="bg-blue-50 dark:bg-blue-900/20 text-blue-700 dark:text-blue-400 p-4 rounded-xl border border-blue-100 dark:border-blue-900 flex items-center gap-3 shadow-sm">
          <span className="text-xl">🔔</span>
          <span className="font-bold">
            {t('오늘은 우리 회사 급여일(')}{payday}{t('일)입니다! 미지급 급여 명세를 확인하세요.')}
          </span>
        </div>
      )}

      {/* 급여대장 상단 필터바 */}
      <PayrollFilterBar
        isDirectorOrAbove={isDirectorOrAbove}
        uniqueBranches={uniqueBranches}
        branchFilter={branchFilter}
        setBranchFilter={setBranchFilter}
        onOpenAlbaModal={() => setShowAlbaModal(true)}
        payrollFilterMonth={payrollFilterMonth}
        setPayrollFilterMonth={setPayrollFilterMonth}
        canViewAllPayroll={canViewAllPayroll}
        payday={payday}
        setPayday={setPayday}
        onSavePayday={onSavePayday}
      />

      {loading ? (
        <div className="py-12 text-center text-gray-400">{t('로딩 중...')}</div>
      ) : (
        visibleBranches.map((branch) => {
          const rows = filtered.filter((p) => p.branch === branch);
          const isExpanded = expandedBranches[branch] !== false;

          return (
            <PayrollBranchSection
              key={branch}
              branch={branch}
              rows={rows}
              isExpanded={isExpanded}
              onToggle={() => toggleBranch(branch)}
              mboGradesMap={mboGradesMap}
              canViewAllPayroll={canViewAllPayroll}
              onSelectPayroll={onSelectPayroll}
              onTogglePaid={onTogglePaid}
            />
          );
        })
      )}
    </div>
  );
}
