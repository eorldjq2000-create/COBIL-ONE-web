"use client";

import React, { useState, useEffect } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Plus, AlertTriangle, Clock, Wrench, Edit } from "lucide-react";
import { formatKstDate } from "@/lib/kst";
import { calibrationStatus } from "@/lib/qms/calibrationStatus";
import { QmsInstrumentFormModal, InstrumentItem } from "./QmsInstrumentFormModal";
import { QmsCalibrationHistory } from "./QmsCalibrationHistory";

export function QmsInstrumentsTab() {
  const { t } = useLanguage();
  const [instruments, setInstruments] = useState<InstrumentItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState<"active" | "retired" | "all">("active");
  const [historyTarget, setHistoryTarget] = useState<InstrumentItem | null>(null);
  const [editTarget, setEditTarget] = useState<InstrumentItem | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const fetchList = async () => {
    setLoading(true);
    try {
      const q = filter === "all" ? "" : `?status=${filter}`;
      const res = await fetch(`/api/qms/instruments${q}`);
      if (res.ok) {
        const data = await res.json();
        setInstruments(data.instruments || []);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchList();
  }, [filter]);

  const now = new Date();
  const dueSoonCount = instruments.filter(
    (i) => i.status !== "retired" && calibrationStatus(i.nextDueAt ? new Date(i.nextDueAt) : null, now) === "due_soon"
  ).length;
  const overdueCount = instruments.filter(
    (i) => i.status !== "retired" && calibrationStatus(i.nextDueAt ? new Date(i.nextDueAt) : null, now) === "overdue"
  ).length;

  return (
    <div className="space-y-4">
      {/* 상단 통계 요약 카드 */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl">
          <div className="flex items-center gap-2 text-neutral-500 text-xs">
            <Wrench className="w-4 h-4" />
            <span>{t("관리 계측기")}</span>
          </div>
          <p className="text-xl font-bold mt-1 text-neutral-900 dark:text-white">{instruments.length}</p>
        </div>
        <div className="p-4 bg-amber-50/60 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/40 rounded-xl">
          <div className="flex items-center gap-2 text-amber-700 dark:text-amber-300 text-xs">
            <Clock className="w-4 h-4" />
            <span>{t("만기 임박 (30일 이내)")}</span>
          </div>
          <p className="text-xl font-bold mt-1 text-amber-600 dark:text-amber-400">{dueSoonCount}</p>
        </div>
        <div className="p-4 bg-rose-50/60 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/40 rounded-xl">
          <div className="flex items-center gap-2 text-rose-700 dark:text-rose-300 text-xs">
            <AlertTriangle className="w-4 h-4" />
            <span>{t("교정 기한 초과")}</span>
          </div>
          <p className="text-xl font-bold mt-1 text-rose-600 dark:text-rose-400">{overdueCount}</p>
        </div>
      </div>

      {/* 필터 및 등록 버튼 바 */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-lg">
          <button
            type="button"
            onClick={() => setFilter("active")}
            className={`px-3 py-1 text-xs rounded font-medium ${filter === "active" ? "bg-white dark:bg-neutral-700 shadow font-bold text-indigo-600 dark:text-indigo-300" : "text-neutral-600 dark:text-neutral-400"}`}
          >
            {t("사용 중")}
          </button>
          <button
            type="button"
            onClick={() => setFilter("retired")}
            className={`px-3 py-1 text-xs rounded font-medium ${filter === "retired" ? "bg-white dark:bg-neutral-700 shadow font-bold text-indigo-600 dark:text-indigo-300" : "text-neutral-600 dark:text-neutral-400"}`}
          >
            {t("폐기/퇴역")}
          </button>
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`px-3 py-1 text-xs rounded font-medium ${filter === "all" ? "bg-white dark:bg-neutral-700 shadow font-bold text-indigo-600 dark:text-indigo-300" : "text-neutral-600 dark:text-neutral-400"}`}
          >
            {t("전체")}
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowCreate(true)}
          className="flex items-center gap-1 bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg text-xs font-semibold"
        >
          <Plus className="w-4 h-4" />
          {t("+ 계측기 신규 등록")}
        </button>
      </div>

      {/* 목록 테이블 */}
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-neutral-50 dark:bg-neutral-800 border-b border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400">
            <tr>
              <th className="p-3">{t("관리번호")}</th>
              <th className="p-3">{t("계측기명")}</th>
              <th className="p-3">{t("모델/위치")}</th>
              <th className="p-3">{t("주기")}</th>
              <th className="p-3">{t("최근 교정일")}</th>
              <th className="p-3">{t("차기 예정일")}</th>
              <th className="p-3">{t("상태")}</th>
              <th className="p-3 text-right">{t("관리")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {loading ? (
              <tr><td colSpan={8} className="p-6 text-center text-neutral-500">{t("로딩 중...")}</td></tr>
            ) : instruments.length === 0 ? (
              <tr><td colSpan={8} className="p-6 text-center text-neutral-500">{t("등록된 계측기가 없습니다.")}</td></tr>
            ) : (
              instruments.map((inst) => {
                const status = inst.status === "retired" ? "retired" : calibrationStatus(inst.nextDueAt ? new Date(inst.nextDueAt) : null, now, inst.status);
                return (
                  <tr key={inst.id} onClick={() => setHistoryTarget(inst)} className="hover:bg-neutral-50/70 dark:hover:bg-neutral-800/50 cursor-pointer">
                    <td className="p-3 font-semibold text-indigo-600 dark:text-indigo-400">{inst.code}</td>
                    <td className="p-3 font-medium text-neutral-900 dark:text-white">{inst.name}</td>
                    <td className="p-3 text-neutral-500">{inst.model || "-"}{inst.location ? ` (${inst.location})` : ""}</td>
                    <td className="p-3">{inst.intervalMonths}{t("개월")}</td>
                    <td className="p-3">{formatKstDate(inst.lastCalibratedAt) || "-"}</td>
                    <td className="p-3 font-medium">{formatKstDate(inst.nextDueAt) || "-"}</td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                        status === "retired" ? "bg-neutral-200 text-neutral-700 dark:bg-neutral-700 dark:text-neutral-300" :
                        status === "out_of_service" ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300" :
                        status === "overdue" ? "bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-300" :
                        status === "due_soon" ? "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300" :
                        status === "ok" ? "bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300" : "bg-neutral-100 text-neutral-500"
                      }`}>
                        {status === "retired" ? t("폐기") : status === "out_of_service" ? t("사용 중지") : status === "overdue" ? t("만기 초과") : status === "due_soon" ? t("만기 임박") : status === "ok" ? t("정상") : t("미교정")}
                      </span>
                    </td>
                    <td className="p-3 text-right" onClick={(e) => e.stopPropagation()}>
                      <button type="button" onClick={() => setEditTarget(inst)} className="p-1 text-neutral-500 hover:text-indigo-600">
                        <Edit className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {showCreate && <QmsInstrumentFormModal isOpen={showCreate} onClose={() => setShowCreate(false)} onSuccess={fetchList} />}
      {editTarget && <QmsInstrumentFormModal isOpen={Boolean(editTarget)} instrument={editTarget} onClose={() => setEditTarget(null)} onSuccess={fetchList} />}
      {historyTarget && <QmsCalibrationHistory instrument={historyTarget} onClose={() => setHistoryTarget(null)} onRecordAdded={fetchList} />}
    </div>
  );
}
