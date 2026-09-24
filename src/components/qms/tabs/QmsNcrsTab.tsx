"use client";

import React from "react";
import { Lock } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { isDocumentAccessible } from "@/lib/retentionAccess";

interface QmsNcrsTabProps {
  ncrs: any[];
  onDisposition: (ncrId: string, action: string) => void;
}

export function QmsNcrsTab({ ncrs, onDisposition }: QmsNcrsTabProps) {
  const { t } = useLanguage();

  return (
    <div className="bg-white dark:bg-neutral-800/80 border border-neutral-200 dark:border-neutral-700 rounded-xl overflow-hidden shadow-sm">
      <table className="w-full text-left text-xs">
        <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
          <tr>
            <th className="p-3">{t("NCR 번호")}</th>
            <th className="p-3">{t("제목 / 결함 내용")}</th>
            <th className="p-3">{t("대상 품목 / LOT")}</th>
            <th className="p-3">{t("영향 수량")}</th>
            <th className="p-3">{t("진행 상태")}</th>
            <th className="p-3">{t("처분 결정")}</th>
            <th className="p-3 text-right">{t("액션")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-200 dark:divide-neutral-700">
          {ncrs.length === 0 ? (
            <tr>
              <td colSpan={7} className="p-8 text-center text-neutral-400">
                {t("발행된 부적합 보고서(NCR)가 없습니다.")}
              </td>
            </tr>
          ) : (
            ncrs.map((n) => {
              const docDate = n.created_at || "";
              const extensionMonths = Number(n.extension_months || 0);
              const isAccessible = isDocumentAccessible({
                documentDate: docDate,
                extensionMonthsPurchased: extensionMonths,
              });

              return (
                <tr
                  key={n.id}
                  className={`hover:bg-neutral-50 dark:hover:bg-neutral-700/40 transition ${
                    !isAccessible ? "bg-amber-50/20 dark:bg-amber-950/10" : ""
                  }`}
                >
                  <td className="p-3 font-mono font-bold text-amber-600 dark:text-amber-400 flex items-center gap-1">
                    {!isAccessible && <Lock className="w-3.5 h-3.5 text-amber-500 shrink-0" />}
                    {n.ncr_number}
                  </td>
                  <td className="p-3">
                    <div
                      className={`font-semibold text-neutral-800 dark:text-neutral-200 ${
                        !isAccessible ? "filter blur-[3px] select-none pointer-events-none" : ""
                      }`}
                    >
                      {n.title}
                    </div>
                    <div className="text-[11px] text-neutral-500 line-clamp-1">{n.defect_description}</div>
                  </td>
                  <td className="p-3">
                    <div>{n.item?.itemName}</div>
                    <div className="text-[10px] text-neutral-400 font-mono">LOT: {n.lot?.lotNumber}</div>
                  </td>
                  <td className="p-3 font-mono font-bold text-rose-500">{n.affected_qty} EA</td>
                  <td className="p-3">
                    <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300">
                      {n.stage || n.status || "UNDER_REVIEW"}
                    </span>
                  </td>
                  <td className="p-3">
                    {n.disposition ? (
                      <span className="px-2 py-0.5 text-[10px] font-bold rounded bg-neutral-200 dark:bg-neutral-700 text-neutral-800 dark:text-neutral-200">
                        {n.disposition.disposition_type || n.disposition.action}
                      </span>
                    ) : (
                      <span className="text-neutral-400 text-[11px]">{t("미결정")}</span>
                    )}
                  </td>
                  <td className="p-3 text-right">
                    {n.stage !== "CLOSED" && n.status !== "CLOSED" && (
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => onDisposition(n.id, "SCRAP")}
                          className="px-2 py-1 bg-rose-50 hover:bg-rose-100 text-rose-600 dark:bg-rose-950 dark:text-rose-400 rounded text-[10px] font-bold transition"
                        >
                          {t("폐기")}
                        </button>
                        <button
                          onClick={() => onDisposition(n.id, "REWORK")}
                          className="px-2 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-600 dark:bg-indigo-950 dark:text-indigo-400 rounded text-[10px] font-bold transition"
                        >
                          {t("재작업")}
                        </button>
                      </div>
                    )}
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
