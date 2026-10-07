"use client";

import React, { useState, useEffect } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Building2, RefreshCw } from "lucide-react";
import type { SupplierQualityReport } from "@/lib/qms/supplierQualityEngine";
import { gradeTone, summarize } from "./qmsSqm.logic";

export function QmsSqmTab() {
  const { t } = useLanguage();
  const [suppliers, setSuppliers] = useState<SupplierQualityReport[]>([]);
  const [unassignedCount, setUnassignedCount] = useState(0);
  const [sampledInspections, setSampledInspections] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/qms/sqm");
      if (!res.ok) throw new Error("fetch failed");
      const data = await res.json();
      setSuppliers(data.suppliers || []);
      setUnassignedCount(data.unassignedCount || 0);
      setSampledInspections(data.sampledInspections || 0);
    } catch {
      setError(t("공급사 품질 데이터를 불러오지 못했습니다."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const summary = summarize(suppliers);

  if (loading) {
    return (
      <div className="bg-white dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-xl p-8 text-center text-xs text-neutral-500">
        {t("데이터를 불러오는 중...")}
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-white dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-xl p-8 text-center space-y-3">
        <p className="text-xs text-rose-500">{error}</p>
        <button
          onClick={loadData}
          className="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-xs inline-flex items-center gap-1"
        >
          <RefreshCw className="w-3 h-3" />
          {t("다시 시도")}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 요약 바 */}
      <div className="bg-white dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-xl p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-neutral-100 dark:border-neutral-700/60">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span className="text-xs font-bold text-neutral-900 dark:text-neutral-100">
              {t("공급사 품질 분석")} ({summary.totalSuppliers})
            </span>
            <span className="text-[11px] text-neutral-400">
              ({t("최근 수입검사 200건 기준")}, {t("검사 표본")}: {sampledInspections})
            </span>
          </div>
          {unassignedCount > 0 && (
            <span className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">
              {t("공급사 미지정 검사")}: {unassignedCount}
            </span>
          )}
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-3 text-center">
          <div className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900/50">
            <div className="text-[10px] text-emerald-700 dark:text-emerald-300 font-semibold">{t("A등급 (우수)")}</div>
            <div className="text-sm font-bold text-emerald-800 dark:text-emerald-200">{summary.A}</div>
          </div>
          <div className="p-2 rounded-lg bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900/50">
            <div className="text-[10px] text-blue-700 dark:text-blue-300 font-semibold">{t("B등급 (양호)")}</div>
            <div className="text-sm font-bold text-blue-800 dark:text-blue-200">{summary.B}</div>
          </div>
          <div className="p-2 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50">
            <div className="text-[10px] text-amber-700 dark:text-amber-300 font-semibold">{t("C등급 (주의)")}</div>
            <div className="text-sm font-bold text-amber-800 dark:text-amber-200">{summary.C}</div>
          </div>
          <div className="p-2 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50">
            <div className="text-[10px] text-rose-700 dark:text-rose-300 font-semibold">{t("D등급 (경고)")}</div>
            <div className="text-sm font-bold text-rose-800 dark:text-rose-200">{summary.D}</div>
          </div>
          <div className="p-2 rounded-lg bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 col-span-2 sm:col-span-1">
            <div className="text-[10px] text-neutral-600 dark:text-neutral-400 font-semibold">{t("신규 발주 주의 권고")}</div>
            <div className={`text-sm font-bold ${summary.orderBlockCount > 0 ? "text-rose-600" : "text-neutral-800 dark:text-neutral-200"}`}>
              {summary.orderBlockCount}
            </div>
          </div>
        </div>
      </div>

      {/* 테이블 */}
      <div className="bg-white dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-xl overflow-hidden shadow-sm">
        {suppliers.length === 0 ? (
          <div className="p-8 text-center text-xs text-neutral-500">
            {t("수입검사 이력이 있는 공급사가 없습니다.")}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
                <tr>
                  <th className="p-3">{t("공급사")}</th>
                  <th className="p-3">{t("검사 수")}</th>
                  <th className="p-3">{t("합격")}</th>
                  <th className="p-3">{t("불합격")}</th>
                  <th className="p-3">{t("합격률")}</th>
                  <th className="p-3">{t("품질 등급")}</th>
                  <th className="p-3">{t("비고")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
                {suppliers.map((s) => (
                  <tr key={s.supplierId} className="hover:bg-neutral-50 dark:hover:bg-neutral-700/50">
                    <td className="p-3">
                      <div className="font-semibold text-neutral-900 dark:text-neutral-100">{s.supplierName}</div>
                      {s.supplierName !== s.supplierId && (
                        <div className="text-[10px] text-neutral-400 font-mono">{s.supplierId}</div>
                      )}
                    </td>
                    <td className="p-3 font-mono">{s.totalInspections}</td>
                    <td className="p-3 font-mono text-emerald-600 dark:text-emerald-400">{s.passedInspections}</td>
                    <td className="p-3 font-mono text-rose-500">{s.failedInspections}</td>
                    <td className="p-3 font-mono font-bold">{s.passRatePercent}%</td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 text-[10px] font-bold rounded ${gradeTone(s.qualityGrade)}`}>
                        {s.qualityGrade} {t("등급")}
                      </span>
                      {s.orderBlockRecommended && (
                        <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-bold rounded bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border border-rose-300 dark:border-rose-800">
                          {t("신규 발주 주의")}
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-neutral-600 dark:text-neutral-400 text-[11px]">{s.notes}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
