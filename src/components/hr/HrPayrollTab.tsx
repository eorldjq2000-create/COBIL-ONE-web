"use client";

import React from "react";
import { Building2, ChevronUp, ChevronDown } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";

import AlbaFreePayrollModal from "./AlbaFreePayrollModal";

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
  const { t, formatCurrency } = useLanguage();
  const apiFetch = useApiClient();
  const [showAlbaModal, setShowAlbaModal] = React.useState(false);

  const filtered = payrolls.filter((p) => !payrollFilterMonth || p.month === payrollFilterMonth);
  const workTypes = ["근무자", "알바", "프리랜서", "퇴직자"];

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
      <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-4 flex flex-wrap items-center gap-3 shadow-sm">
        {isDirectorOrAbove && uniqueBranches.length > 1 && (
          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-md text-sm bg-transparent"
          >
            <option value="">{t('전 지점 (섹션 분리)')}</option>
            {uniqueBranches.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
        )}
        
        <button
          onClick={() => setShowAlbaModal(true)}
          className="px-3 py-1.5 bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/40 dark:hover:bg-indigo-900/40 text-indigo-600 dark:text-indigo-400 border border-indigo-200 dark:border-indigo-800 rounded-lg text-xs font-bold transition flex items-center gap-1"
        >
          {t('🧮 알바/3.3% 원천징수 계산')}
        </button>

        <div className="flex items-center gap-2 ml-auto">
          <label className="text-sm text-gray-500 font-medium">{t('귀속월:')}</label>
          <input
            type="month"
            value={payrollFilterMonth}
            onChange={(e) => setPayrollFilterMonth(e.target.value)}
            className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-md text-sm bg-transparent font-semibold"
          />
          {payrollFilterMonth && (
            <button onClick={() => setPayrollFilterMonth("")} className="text-xs text-indigo-500 hover:underline">
              {t('초기화')}
            </button>
          )}
        </div>
        {canViewAllPayroll && (
          <div className="flex items-center gap-2 text-sm text-gray-500 border-l dark:border-neutral-700 pl-3">
            <span>{t('급여일: 매월')}</span>
            <input
              type="number"
              min="1"
              max="31"
              value={payday}
              onChange={(e) => setPayday(e.target.value)}
              onBlur={(e) => onSavePayday(e.target.value)}
              placeholder={t('일')}
              className="w-14 px-2 py-1 border border-gray-300 dark:border-neutral-700 rounded bg-transparent text-center font-bold"
            />
            <span>{t('일')}</span>
          </div>
        )}
      </div>

      {loading ? (
        <div className="py-12 text-center text-gray-400">{t('로딩 중...')}</div>
      ) : (
        visibleBranches.map((branch) => {
          const rows = filtered.filter((p) => p.branch === branch);
          const totalNet = rows.filter((p) => p.status === "PAID").reduce((s: number, p: any) => s + (p.net_pay || 0), 0);
          const isExpanded = expandedBranches[branch] !== false;

          return (
            <div key={branch} className="border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden shadow-sm">
              <button
                onClick={() => toggleBranch(branch)}
                className="w-full flex items-center justify-between p-4 bg-gray-50 dark:bg-neutral-950 hover:bg-gray-100 dark:hover:bg-neutral-900 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-3">
                  <Building2 className="w-4 h-4 text-indigo-500" />
                  <span className="font-bold text-gray-800 dark:text-gray-100">{branch}</span>
                  <span className="px-2 py-0.5 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 text-xs font-semibold rounded-full">
                    {rows.length}{t('건')}
                  </span>
                </div>
                {isExpanded ? <ChevronUp className="w-4 h-4 text-gray-400" /> : <ChevronDown className="w-4 h-4 text-gray-400" />}
              </button>

              {isExpanded && (
                <div>
                  {rows.length > 0 && totalNet > 0 && (
                    <div className="px-4 py-2 bg-indigo-50 dark:bg-indigo-900/10 border-b dark:border-neutral-800 text-sm text-indigo-700 dark:text-indigo-300 font-medium">
                      {t('이 지점 지급완료 합계:')} {formatCurrency(totalNet)}
                    </div>
                  )}
                  <div className="p-4 space-y-6">
                    {rows.length === 0 ? (
                      <div className="py-6 text-center text-gray-400">{t('이 지점의 급여 기록이 없습니다.')}</div>
                    ) : (
                      workTypes.map((wt) => {
                        const typeRows = rows.filter((r) => r.work_type === wt);
                        if (typeRows.length === 0) return null;
                        return (
                          <div key={wt} className="space-y-2">
                            <h4 className="font-semibold text-gray-700 dark:text-gray-300 flex items-center gap-2">
                              <span className="w-1.5 h-4 bg-indigo-500 rounded-full"></span>
                              {t(wt)} <span className="text-xs text-gray-400 font-normal">({typeRows.length})</span>
                            </h4>
                            <div className="border border-gray-100 dark:border-neutral-800 rounded-lg overflow-hidden">
                              <table className="w-full text-sm">
                                <thead className="bg-gray-50 dark:bg-neutral-800 text-xs uppercase text-gray-500">
                                  <tr>
                                    <th className="px-4 py-2 text-left">{t('이름')}</th>
                                    <th className="px-4 py-2 text-center">{t('귀속월')}</th>
                                    <th className="px-4 py-2 text-right">{t('기본급')}</th>
                                    <th className="px-4 py-2 text-right">{t('상여/공제')}</th>
                                    <th className="px-4 py-2 text-right">{t('실수령액')}</th>
                                    <th className="px-4 py-2 text-center">{t('메모')}</th>
                                    <th className="px-4 py-2 text-center">{t('상태')}</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-gray-100 dark:divide-neutral-800">
                                  {typeRows.map((p) => (
                                    <tr key={p.id} className="hover:bg-gray-50 dark:hover:bg-neutral-800/50">
                                      <td className="px-4 py-2 font-medium">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <span>{p.employee_name}</span>
                                          <span className="text-xs text-gray-400">{p.rank}</span>
                                          {mboGradesMap[p.employee_uid] && (
                                            <span className="px-1.5 py-0.5 text-[10px] font-extrabold bg-purple-50 dark:bg-purple-950 text-purple-600 dark:text-purple-400 border border-purple-200 dark:border-purple-800 rounded">
                                              MBO: {mboGradesMap[p.employee_uid]}
                                            </span>
                                          )}
                                        </div>
                                      </td>
                                      <td className="px-4 py-2 text-center text-gray-500">{p.month}</td>
                                      <td className="px-4 py-2 text-right">{p.base_salary ? formatCurrency(p.base_salary) : "" }</td>
                                      <td className="px-4 py-2 text-right text-[11px]">
                                        <span className="text-blue-600">+{p.bonus?.toLocaleString()}</span> / <span className="text-red-500">-{p.deduction?.toLocaleString()}</span>
                                      </td>
                                      <td className="px-4 py-2 text-right font-bold text-indigo-600">{p.net_pay ? formatCurrency(p.net_pay) : ""}</td>
                                      <td className="px-4 py-2 text-center text-[11px] text-gray-500 truncate max-w-[80px]" title={p.memo}>{p.memo || "-"}</td>
                                      <td className="px-4 py-2 text-center flex items-center justify-center gap-1">
                                        <button onClick={() => onSelectPayroll(p)} className="px-2 py-1 bg-blue-50 text-blue-600 border border-blue-200 hover:bg-blue-100 rounded text-xs font-medium transition cursor-pointer">{t('명세서')}</button>
                                        {canViewAllPayroll ? (
                                          <button onClick={() => onTogglePaid(p.id, p.status)} className={`px-2 py-0.5 rounded-full text-[11px] font-semibold hover:opacity-80 transition cursor-pointer ${p.status === "PAID" ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500 border border-gray-200"}`}>{p.status === "PAID" ? "지급완료" : "미지급"}</button>
                                        ) : (
                                          <span className={`px-2 py-0.5 rounded-full text-[11px] ${p.status === "PAID" ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"}`}>{p.status === "PAID" ? "지급완료" : "미지급"}</span>
                                        )}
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
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
