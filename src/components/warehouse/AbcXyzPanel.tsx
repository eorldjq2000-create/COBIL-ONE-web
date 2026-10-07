"use client";

import React, { useState } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { BarChart3, RefreshCw, AlertCircle, Info, Layers } from "lucide-react";

interface AbcXyzItem {
  itemCode: string;
  itemName: string;
  abcClass: "A" | "B" | "C";
  xyzClass: "X" | "Y" | "Z";
  matrixCode: string;
  totalAnnualValue: number;
  safetyStock: number;
  reorderPoint: number;
}

interface AbcXyzResponse {
  items: AbcXyzItem[];
  matrix: Record<string, number>;
  months: string[];
  truncated: boolean;
}

const MATRIX_CELLS = [
  { code: "AX", label: "AX", desc: "고가치·안정" },
  { code: "AY", label: "AY", desc: "고가치·변동" },
  { code: "AZ", label: "AZ", desc: "고가치·불규칙" },
  { code: "BX", label: "BX", desc: "중가치·안정" },
  { code: "BY", label: "BY", desc: "중가치·변동" },
  { code: "BZ", label: "BZ", desc: "중가치·불규칙" },
  { code: "CX", label: "CX", desc: "저가치·안정" },
  { code: "CY", label: "CY", desc: "저가치·변동" },
  { code: "CZ", label: "CZ", desc: "저가치·불규칙" },
];

function formatNum(val: number): string {
  return new Intl.NumberFormat("ko-KR").format(val);
}

export default function AbcXyzPanel() {
  const { t } = useLanguage();
  const [data, setData] = useState<AbcXyzResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [hasExecuted, setHasExecuted] = useState<boolean>(false);

  const handleRunAnalysis = async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const res = await fetch("/api/warehouse/abc-xyz");
      if (res.status === 429) {
        setErrorMessage(t("오늘 분석 횟수를 모두 사용했습니다."));
        setHasExecuted(true);
        setData(null);
        return;
      }
      const json = await res.json();
      if (!res.ok) {
        setErrorMessage(json.error || t("분석 중 오류가 발생했습니다."));
        setData(null);
      } else {
        setData(json);
      }
      setHasExecuted(true);
    } catch {
      setErrorMessage(t("분석 중 오류가 발생했습니다."));
      setData(null);
      setHasExecuted(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
            <BarChart3 className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm md:text-base font-bold text-neutral-900 dark:text-white">
              {t("ABC-XYZ 9분면 재고 분석")}
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              {t("최근 12개월 출고 추이와 가치를 기반으로 안전재고 및 재발주점(ROP)을 산출합니다.")}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleRunAnalysis}
          disabled={loading}
          className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 disabled:bg-neutral-400 rounded-xl transition shadow-xs shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          {loading ? t("분석 중...") : t("분석 실행")}
        </button>
      </div>

      {errorMessage && (
        <div className="flex items-center gap-2 p-3 text-xs text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {hasExecuted && data && data.truncated && (
        <div className="flex items-center gap-2 p-3 text-xs text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 rounded-xl">
          <Info className="w-4 h-4 shrink-0" />
          <span>{t("데이터가 많아 상위 300개 품목 또는 최근 5,000건의 출고 데이터만 분석되었습니다.")}</span>
        </div>
      )}

      {hasExecuted && data && data.items.length === 0 && (
        <div className="py-8 text-center text-xs text-neutral-400 border border-dashed border-neutral-200 dark:border-neutral-800 rounded-xl">
          {t("출고 이력이 쌓이면 분석할 수 있습니다.")}
        </div>
      )}

      {hasExecuted && data && data.items.length > 0 && (
        <div className="space-y-4 pt-1">
          <div>
            <h3 className="text-xs font-bold text-neutral-700 dark:text-neutral-300 mb-2 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-indigo-500" />
              {t("9분면 매트릭스 현황")}
            </h3>
            <div className="grid grid-cols-3 gap-2 text-xs">
              {MATRIX_CELLS.map((cell) => {
                const count = data.matrix?.[cell.code] || 0;
                return (
                  <div
                    key={cell.code}
                    className="p-2.5 rounded-xl border border-neutral-100 dark:border-neutral-800 bg-neutral-50/60 dark:bg-neutral-800/40 flex flex-col justify-between"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-indigo-600 dark:text-indigo-400">{cell.label}</span>
                      <span className="font-extrabold text-neutral-900 dark:text-white">{count}{t("건")}</span>
                    </div>
                    <span className="text-[10px] text-neutral-400 mt-1">{t(cell.desc)}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div>
            <h3 className="text-xs font-bold text-neutral-700 dark:text-neutral-300 mb-2">
              {t("품목별 분석 결과")}
            </h3>
            <div className="overflow-x-auto max-h-72 overflow-y-auto border border-neutral-200 dark:border-neutral-800 rounded-xl">
              <table className="w-full text-left text-xs text-neutral-700 dark:text-neutral-300">
                <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 sticky top-0">
                  <tr>
                    <th className="py-2 px-3 font-semibold">{t("품목코드")}</th>
                    <th className="py-2 px-3 font-semibold">{t("품목명")}</th>
                    <th className="py-2 px-3 font-semibold text-center">{t("분류")}</th>
                    <th className="py-2 px-3 font-semibold text-right">{t("연간 출고금액")}</th>
                    <th className="py-2 px-3 font-semibold text-right">{t("권고 안전재고")}</th>
                    <th className="py-2 px-3 font-semibold text-right">{t("재발주점(ROP)")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800">
                  {data.items.map((row) => (
                    <tr key={row.itemCode} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/50">
                      <td className="py-2 px-3 font-mono text-[11px]">{row.itemCode}</td>
                      <td className="py-2 px-3 font-medium text-neutral-900 dark:text-white">{row.itemName}</td>
                      <td className="py-2 px-3 text-center">
                        <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800">
                          {row.matrixCode}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right font-mono">
                        {formatNum(row.totalAnnualValue)}{t("원")}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-emerald-600 dark:text-emerald-400 font-bold">
                        {formatNum(row.safetyStock)}
                      </td>
                      <td className="py-2 px-3 text-right font-mono text-blue-600 dark:text-blue-400 font-bold">
                        {formatNum(row.reorderPoint)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
