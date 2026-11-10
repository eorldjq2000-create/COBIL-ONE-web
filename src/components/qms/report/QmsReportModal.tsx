"use client";

import React, { useState, useEffect, useCallback } from "react";
import { X, Download, Calendar } from "lucide-react";
import ModalPortal from "@/components/common/ModalPortal";
import BranchMultiSelect from "@/components/common/BranchMultiSelect";
import { useLanguage } from "@/contexts/LanguageContext";
import { v2List } from "@/lib/v2/client";
import { exportQmsReportExcel, type QmsReportExcelInput } from "./qmsReportExcel";

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

type PeriodPreset = "thisMonth" | "lastMonth" | "thisYear" | "custom";

function getKstDateRange(preset: PeriodPreset): { from: string; to: string } {
  const now = new Date();
  const kst = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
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
  if (preset === "thisYear") return { from: `${y}-01-01`, to: `${y}-12-31` };
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mm = String(m).padStart(2, "0");
  return { from: `${y}-${mm}-01`, to: `${y}-${mm}-${String(lastDay).padStart(2, "0")}` };
}

export function QmsReportModal({ isOpen, onClose }: Props) {
  const { t } = useLanguage();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [report, setReport] = useState<QmsReportExcelInput | null>(null);
  const [preset, setPreset] = useState<PeriodPreset>("thisMonth");
  const [dateRange, setDateRange] = useState(() => getKstDateRange("thisMonth"));
  const [selectedBranches, setSelectedBranches] = useState<string[]>([]);

  const loadReport = useCallback(async (from: string, to: string, _branches: string[]) => {
    setLoading(true);
    setError(null);
    try {
      const [inspRes, ncrRes, capaRes] = await Promise.all([
        v2List<any>("quality-inspections", { limit: 200 }).catch(() => ({ rows: [] })),
        v2List<any>("nonconformances", { limit: 200 }).catch(() => ({ rows: [] })),
        v2List<any>("capas", { limit: 200 }).catch(() => ({ rows: [] })),
      ]);
      const inspections = inspRes.rows || [];
      const ncrs = ncrRes.rows || [];
      const capas = capaRes.rows || [];
      const totalInsp = inspections.length;
      const passInsp = inspections.filter((i: any) => i.status === "PASSED").length;
      const failInsp = inspections.filter((i: any) => i.status === "FAILED").length;
      const passRate = totalInsp > 0 ? Math.round((passInsp / totalInsp) * 1000) / 10 : null;

      setReport({
        from, to,
        inspections: { total: totalInsp, pass: passInsp, fail: failInsp, passRate, byMonth: [], byType: {} },
        ncr: { open: ncrs.filter((n: any) => n.status !== "CLOSED").length, byStage: {} },
        capa: {
          open: capas.filter((c: any) => c.status !== "VERIFIED" && c.status !== "CLOSED").length,
          verified: capas.filter((c: any) => c.status === "VERIFIED").length,
          byStage: {},
        },
      });
    } catch (err: any) {
      setError(err?.message || t("품질 보고서 데이터를 불러오지 못했습니다."));
    } finally {
      setLoading(false);
    }
  }, [t]);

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

  const downloadExcel = useCallback(async () => {
    if (!report) return;
    await exportQmsReportExcel(report);
  }, [report]);

  if (!isOpen) return null;

  const branchScopeText = selectedBranches.length === 0
    ? (t("qms.report.allBranches") || "전 지점 합산")
    : (t("qms.report.selectedBranches") || "선택 지점 {n}곳 합산").replace("{n}", String(selectedBranches.length));

  const STAT_CARDS = report ? [
    { label: t("총 검사 건수"), val: report.inspections.total, valCls: "text-neutral-800 dark:text-neutral-100" },
    { label: t("검사 합격률"), val: report.inspections.passRate !== null ? `${report.inspections.passRate}%` : "-", valCls: "text-emerald-600" },
    { label: t("불합격 건수"), val: report.inspections.fail, valCls: "text-rose-600" },
    { label: t("미종결 NCR"), val: report.ncr.open, valCls: "text-amber-600" },
    { label: t("미종결 CAPA"), val: report.capa.open, valCls: "text-amber-600" },
    { label: t("효과성 검증 완료"), val: report.capa.verified, valCls: "text-indigo-600" },
  ] : [];

  const PRESETS: Array<[PeriodPreset, string]> = [
    ["thisMonth", t("이번 달")], ["lastMonth", t("지난 달")], ["thisYear", t("올해")], ["custom", t("직접 선택")]
  ];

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
              {PRESETS.map(([pKey, label]) => (
                <button key={pKey} type="button" onClick={() => handleSelectPreset(pKey)} className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${preset === pKey ? "bg-indigo-600 text-white" : "bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300"}`}>{label}</button>
              ))}
            </div>
            <BranchMultiSelect value={selectedBranches} onChange={handleBranchChange} />
          </div>

          <div className="flex items-center gap-2 text-xs text-neutral-600 dark:text-neutral-400">
            <span className="font-semibold text-neutral-800 dark:text-neutral-200">{branchScopeText}</span>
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
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {STAT_CARDS.map(c => (
                <div key={c.label} className="p-3 bg-neutral-50 dark:bg-neutral-800/60 rounded-lg border border-neutral-200 dark:border-neutral-700/60">
                  <div className="text-[11px] text-neutral-500">{c.label}</div>
                  <div className={`text-lg font-bold ${c.valCls}`}>{c.val}</div>
                </div>
              ))}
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
