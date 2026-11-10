"use client";

import React, { useState, useEffect, useCallback, useRef } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useAuth } from "@/contexts/AuthContext";
import { Wrench, CheckCircle2, AlertCircle } from "lucide-react";
import { v2List } from "@/lib/v2/client";
import { QmsCalibrationHistory } from "./QmsCalibrationHistory";

export interface EquipmentRow {
  id?: string;
  code: string;
  name: string;
  equipment_type: string;
  status: string;
}

export function QmsInstrumentsTab() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const companyId = appUser?.company_code || 'COMP-A';
  const [instruments, setInstruments] = useState<EquipmentRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "ACTIVE" | "RETIRED">("all");
  const [historyTarget, setHistoryTarget] = useState<EquipmentRow | null>(null);

  const tRef = useRef(t);
  tRef.current = t;

  const fetchList = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await v2List<EquipmentRow>("equipment", {}, { companyId });
      setInstruments(res.rows || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : tRef.current("계측기 목록 조회 실패"));
      setInstruments([]);
    } finally {
      setLoading(false);
    }
  }, [companyId]);

  useEffect(() => {
    fetchList();
  }, [fetchList]);

  const activeCount = instruments.filter((i) => i.status === "ACTIVE").length;
  const nonActiveCount = instruments.length - activeCount;

  const filtered = instruments.filter((i) => {
    if (filter === "all") return true;
    return i.status === filter;
  });

  return (
    <div className="space-y-4">
      {error && (
        <div data-testid="instruments-fetch-error" className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-lg text-xs text-rose-600 dark:text-rose-400">
          {error}
        </div>
      )}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl">
          <div className="flex items-center gap-2 text-neutral-500 text-xs">
            <Wrench className="w-4 h-4" />
            <span>{t("관리 계측기/설비")}</span>
          </div>
          <p className="text-xl font-bold mt-1 text-neutral-900 dark:text-white">{instruments.length}</p>
        </div>
        <div className="p-4 bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/40 rounded-xl">
          <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-300 text-xs">
            <CheckCircle2 className="w-4 h-4" />
            <span>{t("사용 중 (ACTIVE)")}</span>
          </div>
          <p className="text-xl font-bold mt-1 text-emerald-600 dark:text-emerald-400">{activeCount}</p>
        </div>
        <div className="p-4 bg-neutral-50/60 dark:bg-neutral-900/40 border border-neutral-200 dark:border-neutral-800 rounded-xl">
          <div className="flex items-center gap-2 text-neutral-600 dark:text-neutral-400 text-xs">
            <AlertCircle className="w-4 h-4" />
            <span>{t("기타/비가동")}</span>
          </div>
          <p className="text-xl font-bold mt-1 text-neutral-600 dark:text-neutral-300">{nonActiveCount}</p>
        </div>
      </div>

      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1 bg-neutral-100 dark:bg-neutral-800 p-1 rounded-lg text-xs">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`px-3 py-1 rounded font-medium ${filter === "all" ? "bg-white dark:bg-neutral-700 shadow font-bold text-indigo-600 dark:text-indigo-300" : "text-neutral-600 dark:text-neutral-400"}`}
          >
            {t("전체")}
          </button>
          <button
            type="button"
            onClick={() => setFilter("ACTIVE")}
            className={`px-3 py-1 rounded font-medium ${filter === "ACTIVE" ? "bg-white dark:bg-neutral-700 shadow font-bold text-indigo-600 dark:text-indigo-300" : "text-neutral-600 dark:text-neutral-400"}`}
          >
            {t("사용 중")}
          </button>
          <button
            type="button"
            onClick={() => setFilter("RETIRED")}
            className={`px-3 py-1 rounded font-medium ${filter === "RETIRED" ? "bg-white dark:bg-neutral-700 shadow font-bold text-indigo-600 dark:text-indigo-300" : "text-neutral-600 dark:text-neutral-400"}`}
          >
            {t("퇴역")}
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
              <tr>
                <th className="p-3">{t("관리번호")}</th>
                <th className="p-3">{t("기기명")}</th>
                <th className="p-3">{t("유형")}</th>
                <th className="p-3">{t("상태")}</th>
                <th className="p-3 text-right">{t("액션")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {loading ? (
                <tr><td colSpan={5} className="p-8 text-center text-neutral-400">{t("로딩 중...")}</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={5} className="p-8 text-center text-neutral-400">{t("등록된 계측기/설비가 없습니다.")}</td></tr>
              ) : (
                filtered.map((inst) => (
                  <tr key={inst.code} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                    <td className="p-3 font-mono font-bold text-indigo-600 dark:text-indigo-400">{inst.code}</td>
                    <td className="p-3 font-semibold text-neutral-800 dark:text-neutral-200">{inst.name}</td>
                    <td className="p-3 text-neutral-600 dark:text-neutral-400">{inst.equipment_type}</td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 text-[10px] font-bold rounded ${inst.status === "ACTIVE" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300" : "bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"}`}>
                        {inst.status}
                      </span>
                    </td>
                    <td className="p-3 text-right">
                      <button
                        type="button"
                        onClick={() => setHistoryTarget(inst)}
                        className="px-2.5 py-1 text-xs rounded border border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 transition font-medium"
                      >
                        {t("교정 이력")}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className="p-3 text-xs text-neutral-500 bg-neutral-50 dark:bg-neutral-900 border-t border-neutral-200 dark:border-neutral-800">
          {t("※ 계측기 시리얼(serial), 설치 위치(location), 교정 주기(interval_months)는 자원 보강 준비 중입니다.")}
        </div>
      </div>

      {historyTarget && (
        <QmsCalibrationHistory
          instrument={{ code: historyTarget.code, name: historyTarget.name }}
          onClose={() => setHistoryTarget(null)}
          onRecordAdded={() => fetchList()}
        />
      )}
    </div>
  );
}
