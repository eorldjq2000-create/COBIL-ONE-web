"use client";

import React from "react";
import { Building2, ChevronUp, ChevronDown } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface PayrollBranchSectionProps {
  branch: string;
  rows: any[];
  isExpanded: boolean;
  onToggle: () => void;
  mboGradesMap: Record<string, string>;
  canViewAllPayroll: boolean;
  onSelectPayroll: (p: any) => void;
  onTogglePaid: (id: string, currentStatus: string) => void;
}

const workTypes = ["근무자", "알바", "프리랜서", "퇴직자"];

export function PayrollBranchSection({
  branch,
  rows,
  isExpanded,
  onToggle,
  mboGradesMap,
  canViewAllPayroll,
  onSelectPayroll,
  onTogglePaid,
}: PayrollBranchSectionProps) {
  const { t, formatCurrency } = useLanguage();

  const totalNet = rows
    .filter((p) => p.status === "PAID")
    .reduce((sum: number, p: any) => sum + (p.net_pay || 0), 0);

  return (
    <div className="border border-gray-200 dark:border-neutral-800 rounded-xl overflow-hidden shadow-sm">
      <button
        onClick={onToggle}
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
                      <div className="overflow-x-auto"><table className="w-full text-sm">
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
                      </table></div>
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
}
