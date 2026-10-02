"use client";

import React from "react";
import { Building2, ChevronUp, ChevronDown } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { LeavePolicyPanel } from "./LeavePolicyPanel";
import LeaveSummaryCards from "./LeaveSummaryCards";
import { useLeaveDecision } from "./useLeaveDecision";

interface HrLeaveTabProps {
  leaves: any[];
  leaveMonth: string;
  setLeaveMonth: (month: string) => void;
  branchFilter: string;
  setBranchFilter: (branch: string) => void;
  uniqueBranches: string[];
  visibleBranches: string[];
  effectiveBranchFilter: string[] | null;
  expandedBranches: Record<string, boolean>;
  toggleBranch: (branch: string) => void;
  isDirectorOrAbove: boolean;
  onRefresh?: () => void | Promise<void>;
}

export function HrLeaveTab({
  leaves,
  leaveMonth,
  setLeaveMonth,
  branchFilter,
  setBranchFilter,
  uniqueBranches,
  visibleBranches,
  effectiveBranchFilter,
  expandedBranches,
  toggleBranch,
  isDirectorOrAbove,
  onRefresh,
}: HrLeaveTabProps) {
  const { t } = useLanguage();
  const { decide, processingId } = useLeaveDecision({ onRefresh });

  const [year, month] = leaveMonth.split("-").map(Number);
  const daysInMonth = new Date(year, month, 0).getDate();
  const firstDay = new Date(year, month - 1, 1).getDay();
  const days = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const blanks = Array.from({ length: firstDay }, (_, i) => i);

  return (
    <div className="space-y-6">
      <LeavePolicyPanel />
      <LeaveSummaryCards />

      <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-4 flex flex-wrap items-center gap-3 shadow-sm">
        {isDirectorOrAbove && uniqueBranches.length > 1 && (
          <select
            value={branchFilter}
            onChange={(e) => setBranchFilter(e.target.value)}
            className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-md text-sm bg-transparent font-medium"
          >
            <option value="">{t('전 지점 (달력 합산)')}</option>
            {uniqueBranches.map((b) => (
              <option key={b} value={b}>{b}</option>
            ))}
          </select>
        )}
        <input
          type="month"
          value={leaveMonth}
          onChange={(e) => setLeaveMonth(e.target.value)}
          className="px-3 py-1.5 border border-gray-300 dark:border-neutral-700 rounded-md text-sm bg-transparent ml-auto font-semibold"
        />
      </div>

      {/* 휴가 일정 달력 */}
      <div className="bg-white dark:bg-neutral-900 rounded-xl border border-gray-200 dark:border-neutral-800 p-4 shadow-sm">
        <h3 className="font-semibold text-gray-800 dark:text-gray-200 mb-3">{t('휴가 일정 달력')}</h3>
        <div className="grid grid-cols-7 gap-px bg-gray-200 dark:bg-neutral-700 rounded-lg overflow-hidden">
          {["일", "월", "화", "수", "목", "금", "토"].map((d) => (
            <div key={d} className="bg-white dark:bg-neutral-900 text-center py-2 text-xs font-medium text-gray-500">{d}</div>
          ))}
          {blanks.map((b) => (
            <div key={`b-${b}`} className="bg-white dark:bg-neutral-900 min-h-[80px] p-1" />
          ))}
          {days.map((d) => {
            const dateStr = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
            const dayLeaves = leaves.filter(
              (l) =>
                l.start_date <= dateStr &&
                l.end_date >= dateStr &&
                l.status === "APPROVED" &&
                (!effectiveBranchFilter || effectiveBranchFilter.length === 0 || effectiveBranchFilter.includes(l.branch))
            );
            const isToday = dateStr === new Date().toISOString().split("T")[0];
            return (
              <div
                key={d}
                className={`bg-white dark:bg-neutral-900 min-h-[80px] p-1.5 flex flex-col gap-0.5 ${
                  isToday ? "ring-2 ring-indigo-400 ring-inset" : ""
                }`}
              >
                <span className={`text-xs font-medium ${new Date(`${dateStr}T00:00:00`).getDay() === 0 ? "text-red-500" : "text-gray-700 dark:text-gray-300"}`}>{d}</span>
                {dayLeaves.map((l) => (
                  <div
                    key={l.id}
                    className="px-1 py-0.5 bg-indigo-50 dark:bg-indigo-900/30 text-indigo-600 dark:text-indigo-400 rounded text-[10px] truncate"
                    title={`${l.employee_name} (${l.type}) - ${l.branch}`}
                  >
                    {l.employee_name} <span className="text-[9px] opacity-70">({l.branch})</span>
                  </div>
                ))}
              </div>
            );
          })}
        </div>
      </div>

      {/* 지점별 신청 내역 섹션 */}
      <div className="space-y-3">
        <h3 className="font-semibold text-gray-800 dark:text-gray-200">{t('이번 달 휴가 신청 내역 (지점별)')}</h3>
        {visibleBranches.map((branch) => {
          const rows = leaves.filter((l) => l.start_date?.startsWith(leaveMonth) && l.branch === branch);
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
                <ul className="divide-y divide-gray-100 dark:divide-neutral-800">
                  {rows.length === 0 ? (
                    <li className="py-4 text-center text-sm text-gray-400">{t('이 지점의 신청 내역이 없습니다.')}</li>
                  ) : (
                    rows.map((l) => (
                      <li key={l.id} className="flex items-center justify-between px-4 py-3 text-sm hover:bg-gray-50 dark:hover:bg-neutral-800/50">
                        <span>
                          <span className="font-medium">{l.employee_name}</span>{" "}
                          <span className="text-xs text-gray-400">{l.rank}</span> · {l.type} ({l.start_date} ~ {l.end_date}){" "}
                          {l.reason && <span className="text-gray-400">- {l.reason}</span>}
                        </span>
                        <div className="flex items-center gap-2">
                          <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                            l.status === "APPROVED" ? "bg-green-100 text-green-700" :
                            l.status === "REJECTED" ? "bg-red-100 text-red-600" : "bg-yellow-100 text-yellow-700"
                          }`}>
                            {l.status === "APPROVED" ? t("승인") : l.status === "REJECTED" ? t("반려") : t("검토중")}
                          </span>
                          {isDirectorOrAbove && l.status !== "APPROVED" && l.status !== "REJECTED" && (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => decide(l.id, "APPROVED")}
                                disabled={processingId === l.id}
                                className="px-2 py-0.5 text-xs font-medium rounded bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                {t("승인")}
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const reason = window.prompt(t("반려 사유를 입력하세요:"));
                                  if (reason !== null) decide(l.id, "REJECTED", reason.trim() || undefined);
                                }}
                                disabled={processingId === l.id}
                                className="px-2 py-0.5 text-xs font-medium rounded bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50"
                              >
                                {t("반려")}
                              </button>
                            </div>
                          )}
                        </div>
                      </li>
                    ))
                  )}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
