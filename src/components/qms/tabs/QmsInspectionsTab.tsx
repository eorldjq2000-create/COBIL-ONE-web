"use client";

import React from "react";
import { Lock } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { isDocumentAccessible } from "@/lib/retentionAccess";

interface QmsInspectionsTabProps {
  inspections: any[];
}

export function QmsInspectionsTab({ inspections }: QmsInspectionsTabProps) {
  const { t } = useLanguage();

  return (
    <div className="bg-white dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-xl overflow-hidden shadow-sm">
      <table className="w-full text-left text-xs">
        <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
          <tr>
            <th className="p-3">{t("검사 번호")}</th>
            <th className="p-3">{t("구분")}</th>
            <th className="p-3">{t("품목명 / 코드")}</th>
            <th className="p-3">{t("LOT 번호")}</th>
            <th className="p-3">{t("시료수 / 불량수")}</th>
            <th className="p-3">{t("판정 (ISO 2859-1)")}</th>
            <th className="p-3">{t("검사 일시")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
          {inspections.length === 0 ? (
            <tr>
              <td colSpan={7} className="p-8 text-center text-neutral-400">
                {t("등록된 품질 검사 내역이 없습니다.")}
              </td>
            </tr>
          ) : (
            inspections.map((i) => {
              const docDate = i.created_at || i.inspection_date || "";
              const extensionMonths = Number(i.extension_months || 0);
              const isAccessible = isDocumentAccessible({
                documentDate: docDate,
                extensionMonthsPurchased: extensionMonths,
              });

              return (
                <tr
                  key={i.id}
                  className={`hover:bg-neutral-50 dark:hover:bg-neutral-700/40 transition ${
                    !isAccessible ? "bg-amber-50/20 dark:bg-amber-950/10" : ""
                  }`}
                >
                  <td className="p-3 font-mono font-bold text-indigo-600 dark:text-indigo-400 flex items-center gap-1">
                    {!isAccessible && <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                    {i.inspection_number}
                  </td>
                  <td className="p-3 font-semibold">{i.inspection_type}</td>
                  <td className="p-3">
                    <div className={!isAccessible ? "filter blur-[3px] select-none pointer-events-none" : ""}>
                      {i.item?.itemName || "품목"}
                    </div>
                    <div className="text-[10px] text-neutral-400 font-mono">{i.item?.canonicalCode}</div>
                    {!isAccessible && (
                      <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 block mt-0.5">
                        {t("🔒 보관기간(5년) 경과 (첨부파일 잠김)")}
                      </span>
                    )}
                  </td>
                  <td className="p-3 font-mono">{i.lot?.lotNumber || "-"}</td>
                  <td className="p-3 font-mono">
                    {i.sample_size}개 / <span className="font-bold text-rose-500">{i.defect_count}개</span>
                  </td>
                  <td className="p-3">
                    <span
                      className={`px-2 py-0.5 text-[10px] font-bold rounded ${
                        i.judgment === "PASS"
                          ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                          : "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300"
                      }`}
                    >
                      {i.judgment}
                    </span>
                  </td>
                  <td className="p-3 text-neutral-400">
                    {new Date(i.created_at || Date.now()).toLocaleDateString()}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
