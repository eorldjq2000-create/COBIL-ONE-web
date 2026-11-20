"use client";

import React, { useState, useEffect } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Building2, RefreshCw } from "lucide-react";
import type { SupplierQualityReport } from "@/lib/qms/supplierQualityEngine";
import { gradeTone, summarize } from "./qmsSqm.logic";
import { v2List } from "@/lib/v2/client";

function calculateGrade(total: number, passed: number) {
  const failed = total - passed;
  const passRate = total > 0 ? Math.round((passed / total) * 100 * 10) / 10 : 100;
  let qualityGrade: 'A' | 'B' | 'C' | 'D' = 'A';
  let orderBlockRecommended = false;
  let notes = '우수 공급사입니다.';
  if (total >= 3) {
    if (passRate < 90) { qualityGrade = 'D'; orderBlockRecommended = true; notes = '불합격률 10% 초과, 신규 발주 제한 권고'; }
    else if (passRate < 95) { qualityGrade = 'C'; notes = '품질 주의 대상 (C등급)'; }
    else if (passRate < 98) { qualityGrade = 'B'; notes = '양호 수준 (B등급)'; }
  } else {
    qualityGrade = failed > 0 ? 'C' : 'A';
    notes = failed > 0 ? '데이터 부족 및 불합격 이력 있음' : '데이터 부족, 지속 관찰';
  }
  return { passRate, qualityGrade, orderBlockRecommended, notes };
}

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
      const [partiesRes, inspRes] = await Promise.all([
        v2List<any>('parties', { limit: 100 }).catch(() => ({ rows: [] })),
        v2List<any>('quality-inspections', { limit: 200 }).catch(() => ({ rows: [] })),
      ]);
      const partyRows = partiesRes.rows || [];
      const inspRows = inspRes.rows || [];
      const supplierMap = new Map<string, { name: string; total: number; passed: number }>();
      for (const p of partyRows) supplierMap.set(p.id, { name: p.legal_name || p.trade_name || p.party_code || p.id, total: 0, passed: 0 });

      let unassigned = 0;
      for (const insp of inspRows) {
        const sId = (insp as any).supplier_id || (insp as any).source_id;
        if (sId && supplierMap.has(sId)) {
          const entry = supplierMap.get(sId)!;
          entry.total++;
          if (insp.status === 'PASSED') entry.passed++;
        } else unassigned++;
      }

      const reportList: SupplierQualityReport[] = [];
      for (const [sId, s] of supplierMap.entries()) {
        if (s.total === 0) continue;
        const { passRate, qualityGrade, orderBlockRecommended, notes } = calculateGrade(s.total, s.passed);
        reportList.push({
          supplierId: sId, supplierName: s.name, totalInspections: s.total,
          passedInspections: s.passed, failedInspections: s.total - s.passed,
          passRatePercent: passRate, qualityGrade, orderBlockRecommended, notes,
        });
      }
      setSuppliers(reportList);
      setUnassignedCount(unassigned);
      setSampledInspections(inspRows.length);
    } catch (err: any) {
      setError(err?.message || t('데이터를 불러오지 못했습니다.'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadData(); }, []);
  const summary = summarize(suppliers);

  if (loading) return <div className="bg-white dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-xl p-8 text-center text-xs text-neutral-500">{t("데이터를 불러오는 중...")}</div>;
  if (error) return (
    <div className="bg-white dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-xl p-8 text-center space-y-3">
      <p className="text-xs text-rose-500">{error}</p>
      <button onClick={loadData} className="px-3 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-xs inline-flex items-center gap-1">
        <RefreshCw className="w-3 h-3" /> {t("다시 시도")}
      </button>
    </div>
  );

  const CARDS = [
    { label: t("A등급 (우수)"), val: summary.A, c: "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 border-emerald-200 dark:border-emerald-900/50", v: "text-emerald-800 dark:text-emerald-200" },
    { label: t("B등급 (양호)"), val: summary.B, c: "bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 border-blue-200 dark:border-blue-900/50", v: "text-blue-800 dark:text-blue-200" },
    { label: t("C등급 (주의)"), val: summary.C, c: "bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 border-amber-200 dark:border-amber-900/50", v: "text-amber-800 dark:text-amber-200" },
    { label: t("D등급 (경고)"), val: summary.D, c: "bg-rose-50 text-rose-700 dark:bg-rose-950/40 dark:text-rose-300 border-rose-200 dark:border-rose-900/50", v: "text-rose-800 dark:text-rose-200" },
  ];

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-xl p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-neutral-100 dark:border-neutral-700/60">
          <div className="flex items-center gap-2">
            <Building2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400" />
            <span className="text-xs font-bold text-neutral-900 dark:text-neutral-100">{t("공급사 품질 분석")} ({summary.totalSuppliers})</span>
            <span className="text-[11px] text-neutral-400">({t("최근 수입검사 200건 기준")}, {t("검사 표본")}: {sampledInspections})</span>
          </div>
          {unassignedCount > 0 && <span className="text-[11px] text-amber-600 dark:text-amber-400 font-medium">{t("공급사 미지정 검사")}: {unassignedCount}</span>}
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 pt-3 text-center">
          {CARDS.map(item => (
            <div key={item.label} className={`p-2 rounded-lg border ${item.c}`}>
              <div className="text-[10px] font-semibold">{item.label}</div>
              <div className={`text-sm font-bold ${item.v}`}>{item.val}</div>
            </div>
          ))}
          <div className="p-2 rounded-lg bg-neutral-50 dark:bg-neutral-800 border border-neutral-200 dark:border-neutral-700 col-span-2 sm:col-span-1">
            <div className="text-[10px] text-neutral-600 dark:text-neutral-400 font-semibold">{t("신규 발주 주의 권고")}</div>
            <div className={`text-sm font-bold ${summary.orderBlockCount > 0 ? "text-rose-600" : "text-neutral-800 dark:text-neutral-200"}`}>{summary.orderBlockCount}</div>
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-xl overflow-hidden shadow-sm">
        {suppliers.length === 0 ? (
          <div className="p-8 text-center text-xs text-neutral-500">{t("수입검사 이력이 있는 공급사가 없습니다.")}</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
                <tr>{[t('공급사'), t('검사 수'), t('합격'), t('불합격'), t('합격률'), t('품질 등급'), t('비고')].map(h => <th key={h} className="p-3">{h}</th>)}</tr>
              </thead>
              <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
                {suppliers.map((s) => (
                  <tr key={s.supplierId} className="hover:bg-neutral-50 dark:hover:bg-neutral-700/50">
                    <td className="p-3">
                      <div className="font-semibold text-neutral-900 dark:text-neutral-100">{s.supplierName}</div>
                      {s.supplierName !== s.supplierId && <div className="text-[10px] text-neutral-400 font-mono">{s.supplierId}</div>}
                    </td>
                    <td className="p-3 font-mono">{s.totalInspections}</td>
                    <td className="p-3 font-mono text-emerald-600 dark:text-emerald-400">{s.passedInspections}</td>
                    <td className="p-3 font-mono text-rose-500">{s.failedInspections}</td>
                    <td className="p-3 font-mono font-bold">{s.passRatePercent}%</td>
                    <td className="p-3">
                      <span className={`px-2 py-0.5 text-[10px] font-bold rounded ${gradeTone(s.qualityGrade)}`}>{s.qualityGrade} {t("등급")}</span>
                      {s.orderBlockRecommended && <span className="ml-1.5 px-1.5 py-0.5 text-[10px] font-bold rounded bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300 border border-rose-300 dark:border-rose-800">{t("신규 발주 주의")}</span>}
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
