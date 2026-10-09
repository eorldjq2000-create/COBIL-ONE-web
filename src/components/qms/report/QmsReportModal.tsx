"use client";

import React, { useState, useEffect, useCallback } from "react";
import { X, Download, Calendar, AlertCircle } from "lucide-react";
import ModalPortal from "@/components/common/ModalPortal";
import BranchMultiSelect from "@/components/common/BranchMultiSelect";
import { useLanguage } from "@/contexts/LanguageContext";
import { useQmsReportDownload } from "./useQmsReportDownload";

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

type PeriodPreset = "thisMonth" | "lastMonth" | "thisYear" | "custom";

function getKstDateRange(preset: PeriodPreset): { from: string; to: string } {
  const now = new Date();
  const kst = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
  const [yStr, mStr] = kst.split("-");
  const y = Number(yStr);
  const m = Number(mStr);

  if (preset === "lastMonth") {
    const prevY = m === 1 ? y - 1 : y;
    const prevM = m === 1 ? 12 : m - 1;
    const lastDay = new Date(Date.UTC(prevY, prevM, 0)).getUTCDate();
    const mm = String(prevM).padStart(2, "0");
    return { from: `${prevY}-${mm}-01`, to: `${prevY}-${mm}-${String(lastDay).padStart(2, "0")}` };
  }
  if (preset === "thisYear") {
    return { from: `${y}-01-01`, to: `${y}-12-31` };
  }
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(lastDay).padStart(2, "0")}` };
}

export function QmsReportModal({ isOpen, onClose }: Props) {
  const { t } = useLanguage();
  const { loading, error, report, fetchReport, downloadExcel } = useQmsReportDownload();
  const [preset, setPreset] = useState<PeriodPreset>("thisMonth");
  const [dateRange, setDateRange] = useState(() => getKstDateRange("thisMonth"));
  const [selectedBranches, setSelectedBranches] = useState<string[]>([]);

  const loadReport = useCallback((from: string, to: string, branches: string[]) => {
    fetchReport(from, to, branches);
  }, [fetchReport]);

  useEffect(() => {
    if (isOpen) {
      const range = getKstDateRange("thisMonth");
      setPreset("thisMonth");
      setDateRange(range);
      setSelectedBranches([]);
      loadReport(range.from, range.to, []);
    }
  }, [isOpen, loadReport]);

  const handleBranchChange = (branches: string[]) => {
    setSelectedBranches(branches);
    loadReport(dateRange.from, dateRange.to, branches);
  };

  const handleSelectPreset = (p: PeriodPreset) => {
    setPreset(p);
    if (p !== "custom") {
      const range = getKstDateRange(p);
      setDateRange(range);
      loadReport(range.from, range.to, selectedBranches);
    }
  };

  if (!isOpen) return null;

  const totalUnrecorded =
    (report?.unrecorded?.inspections || 0) +
    (report?.unrecorded?.ncrs || 0) +
    (report?.unrecorded?.capas || 0);

  const branchScopeText =
    selectedBranches.length === 0
      ? (t('qms.report.allBranches') || '전 지점 합산')
      : (t('qms.report.selectedBranches') || '선택 지점 {n}곳 합산').replace('{n}', String(selectedBranches.length));

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-2xl max-w-2xl w-full p-6 text-neutral-800 dark:text-neutral-100 flex flex-col gap-4">
          <div className="flex items-center justify-between pb-3 border-b border-neutral-200 dark:border-neutral-800">
            <h2 className="text-lg font-bold flex items-center gap-2">
              <Calendar className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
              {t("품질 보고서")}
            </h2>
            <button type="button" onClick={onClose} className="p-1 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-neutral-500">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              <button type="button" onClick={() => handleSelectPreset("thisMonth")} className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${preset === "thisMonth" ? "bg-indigo-600 text-white" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300"}`}>{t("이번 달")}</button>
              <button type="button" onClick={() => handleSelectPreset("lastMonth")} className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${preset === "lastMonth" ? "bg-indigo-600 text-white" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300"}`}>{t("지난 달")}</button>
              <button type="button" onClick={() => handleSelectPreset("thisYear")} className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${preset === "thisYear" ? "bg-indigo-600 text-white" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300"}`}>{t("올해")}</button>
              <button type="button" onClick={() => handleSelectPreset("custom")} className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${preset === "custom" ? "bg-indigo-600 text-white" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300"}`}>{t("직접 선택")}</button>
            </div>
            <BranchMultiSelect value={selectedBranches} onChange={handleBranchChange} />
          </div>

          <div className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
            <span className="font-semibold text-neutral-800 dark:text-neutral-200">{branchScopeText}</span>
            {totalUnrecorded > 0 && (
              <span className="text-amber-600 dark:text-amber-400">
                ({(t('qms.report.unrecorded') || '지점 미기록 이전 기록 {n}건 제외').replace('{n}', String(totalUnrecorded))})
              </span>
            )}
          </div>

          {preset === "custom" && (
            <div className="flex items-center gap-2 flex-wrap text-xs bg-neutral-50 dark:bg-neutral-800/50 p-2.5 rounded-lg">
              <span>{t("시작일")}:</span>
              <input type="date" value={dateRange.from} onChange={(e) => setDateRange((prev) => ({ ...prev, from: e.target.value }))} className="px-2 py-1 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800" />
              <span>{t("종료일")}:</span>
              <input type="date" value={dateRange.to} onChange={(e) => setDateRange((prev) => ({ ...prev, to: e.target.value }))} className="px-2 py-1 rounded border border-neutral-300 dark:border-neutral-700 bg-white dark:bg-neutral-800" />
              <button type="button" onClick={() => loadReport(dateRange.from, dateRange.to, selectedBranches)} className="px-3 py-1 bg-indigo-600 text-white font-semibold rounded hover:bg-indigo-700">{t("조회")}</button>
            </div>
          )}

          {error && <div className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 p-2.5 rounded-lg">{error}</div>}
          {loading && <div className="text-xs text-neutral-500 py-6 text-center">{t("데이터 조회 중...")}</div>}

          {!loading && report && (
            <div className="flex flex-col gap-3">
              {report.truncated && (
                <div className="flex items-center gap-1.5 text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 p-2.5 rounded-lg">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  {t("최대 2,000건을 초과한 데이터가 있어 일부만 집계되었습니다.")}
                </div>
              )}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 rounded-lg border border-neutral-200 dark:border-neutral-700/60">
                  <div className="text-[11px] text-neutral-500">{t("총 검사 건수")}</div>
                  <div className="text-lg font-bold text-neutral-800 dark:text-neutral-100">{report.inspections.total}</div>
                </div>
                <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 rounded-lg border border-neutral-200 dark:border-neutral-700/60">
                  <div className="text-[11px] text-neutral-500">{t("검사 합격률")}</div>
                  <div className="text-lg font-bold text-emerald-600">{report.inspections.passRate !== null ? `${report.inspections.passRate}%` : "-"}</div>
                </div>
                <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 rounded-lg border border-neutral-200 dark:border-neutral-700/60">
                  <div className="text-[11px] text-neutral-500">{t("불합격 건수")}</div>
                  <div className="text-lg font-bold text-rose-600">{report.inspections.fail}</div>
                </div>
                <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 rounded-lg border border-neutral-200 dark:border-neutral-700/60">
                  <div className="text-[11px] text-neutral-500">{t("미종결 NCR")}</div>
                  <div className="text-lg font-bold text-amber-600">{report.ncr.open}</div>
                </div>
                <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 rounded-lg border border-neutral-200 dark:border-neutral-700/60">
                  <div className="text-[11px] text-neutral-500">{t("미종결 CAPA")}</div>
                  <div className="text-lg font-bold text-amber-600">{report.capa.open}</div>
                </div>
                <div className="p-3 bg-neutral-50 dark:bg-neutral-800/60 rounded-lg border border-neutral-200 dark:border-neutral-700/60">
                  <div className="text-[11px] text-neutral-500">{t("효과성 검증 완료")}</div>
                  <div className="text-lg font-bold text-indigo-600">{report.capa.verified}</div>
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-neutral-200 dark:border-neutral-800 mt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-lg text-xs font-semibold bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-300 transition">{t("닫기")}</button>
            <button type="button" onClick={downloadExcel} disabled={!report || loading} className="flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white disabled:opacity-50 transition shadow-sm">
              <Download className="w-4 h-4" />
              {t("엑셀 다운로드")}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
