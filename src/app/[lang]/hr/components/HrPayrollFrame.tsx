"use client";

import React, { useState, useEffect } from "react";
import { Lock, Unlock, FileSpreadsheet } from "lucide-react";
import { HrTabNavigation } from "@/components/hr/HrTabNavigation";
import { HrPayrollTab } from "@/components/hr/HrPayrollTab";
import { useHrDashboard } from "@/hooks/useHrDashboard";
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";
import { useWithholdingExport } from "@/hooks/hr/useWithholdingExport";
import { toKstDateString } from "@/lib/kst";
import { toast } from "sonner";

interface HrPayrollFrameProps {
  hr: ReturnType<typeof useHrDashboard>;
  visibleBranches: string[];
}

export function HrPayrollFrame({ hr, visibleBranches }: HrPayrollFrameProps) {
  const { t } = useLanguage();
  const apiFetch = useApiClient();
  const { exportWithholdingExcel } = useWithholdingExport();

  const targetMonth = hr.payrollFilterMonth || toKstDateString().slice(0, 7);

  const [isLocked, setIsLocked] = useState(false);
  const [locking, setLocking] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch(`/api/hr/payroll/lock?month=${targetMonth}`)
      .then(async (res) => {
        if (!res.ok) return;
        const data = await res.json();
        if (active) setIsLocked(Boolean(data.locked));
      })
      .catch((err: unknown) => {
        console.error("[PAYROLL_LOCK_FETCH_ERROR]", err);
      });
    return () => {
      active = false;
    };
  }, [apiFetch, targetMonth]);

  const handleToggleLock = async () => {
    setLocking(true);
    try {
      const nextLocked = !isLocked;
      const res = await apiFetch("/api/hr/payroll/lock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ month: targetMonth, locked: nextLocked }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "마감 상태 변경 실패");
      }
      setIsLocked(nextLocked);
      toast.success(t("급여 마감 상태가 변경되었습니다."));
      await hr.loadAll();
    } catch (err: unknown) {
      console.error("[TOGGLE_LOCK_ERROR]", err);
      const msg = err instanceof Error ? err.message : "마감 처리 중 오류가 발생했습니다.";
      toast.error(msg);
    } finally {
      setLocking(false);
    }
  };

  const isPrivileged = Boolean(hr.canViewAllPayroll || hr.isDirectorOrAbove);

  return (
    <section 
      id="hr-payroll" 
      className="w-full h-[100dvh] shrink-0 overflow-hidden"
      style={{ scrollSnapAlign: "start", scrollSnapStop: "always" }}
    >
      <main className="w-full h-full overflow-y-auto custom-scrollbar max-w-7xl mx-auto p-4 md:p-8 space-y-6">
        <HrTabNavigation currentTab={hr.tab} onSwitchTab={hr.switchTab} />

        <div className="flex flex-wrap items-center justify-between gap-3 bg-white/70 dark:bg-neutral-800/70 backdrop-blur p-4 rounded-xl border border-gray-200/60 dark:border-neutral-700/60 shadow-sm">
          <div className="flex items-center gap-2">
            <span className="text-sm font-semibold text-gray-700 dark:text-gray-300">
              {targetMonth}
            </span>
            {isLocked ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-red-100 text-red-700 dark:bg-red-950/40 dark:text-red-400">
                <Lock className="w-3.5 h-3.5" />
                {t("급여 마감됨")}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-100 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
                <Unlock className="w-3.5 h-3.5" />
                {t("급여 작성 중")}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => exportWithholdingExcel(hr.payrolls, targetMonth)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs md:text-sm font-medium bg-emerald-600 text-white hover:bg-emerald-700 transition shadow-sm cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              {t("원천징수 집계 엑셀")}
            </button>
            {isPrivileged && (
              <button
                type="button"
                disabled={locking}
                onClick={handleToggleLock}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs md:text-sm font-medium transition shadow-sm cursor-pointer disabled:opacity-50 ${
                  isLocked
                    ? "bg-amber-600 hover:bg-amber-700 text-white"
                    : "bg-indigo-600 hover:bg-indigo-700 text-white"
                }`}
              >
                {isLocked ? <Unlock className="w-4 h-4" /> : <Lock className="w-4 h-4" />}
                {isLocked ? t("급여 마감 해제") : t("이번 달 급여 마감")}
              </button>
            )}
          </div>
        </div>

        <HrPayrollTab
          payrolls={hr.payrolls}
          loading={hr.loading}
          payday={hr.payday}
          setPayday={hr.setPayday}
          payrollFilterMonth={hr.payrollFilterMonth}
          setPayrollFilterMonth={hr.setPayrollFilterMonth}
          branchFilter={hr.branchFilter}
          setBranchFilter={hr.setBranchFilter}
          uniqueBranches={hr.uniqueBranches}
          visibleBranches={visibleBranches}
          expandedBranches={hr.expandedBranches}
          toggleBranch={hr.toggleBranch}
          canViewAllPayroll={Boolean(hr.canViewAllPayroll)}
          isDirectorOrAbove={Boolean(hr.isDirectorOrAbove)}
          allStaff={hr.allStaff}
          payrollSettings={hr.payrollSettings}
          onSubmitPayroll={hr.handlePayroll}
          onSelectPayroll={(p) => {
            hr.setSelectedPayroll(p);
            hr.setShowPayStubViewer(true);
          }}
          onTogglePaid={(id, status) => hr.handleTogglePaid(id, status)}
          onSavePayday={(val) => hr.handleSavePayday(val)}
        />
        <div className="h-[200px] shrink-0 w-full" />
      </main>
    </section>
  );
}
