"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";

interface CrmCustomersTabProps {
  customers: any[];
}

export function CrmCustomersTab({ customers }: CrmCustomersTabProps) {
  const { t } = useLanguage();

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden shadow-sm">
      <table className="w-full text-left text-xs">
        <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
          <tr>
            <th className="p-3">{t("고객 코드")}</th>
            <th className="p-3">{t("고객사명")}</th>
            <th className="p-3">{t("사업자등록번호")}</th>
            <th className="p-3">{t("담당자")}</th>
            <th className="p-3">{t("등급")}</th>
            <th className="p-3">{t("PII 법정보존기한")}</th>
            <th className="p-3">{t("상태")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {customers.length === 0 ? (
            <tr>
              <td colSpan={7} className="p-6 text-center text-neutral-400">
                {t("등록된 고객사가 없습니다.")}
              </td>
            </tr>
          ) : (
            customers.map((cust) => (
              <tr key={cust.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition">
                <td className="p-3 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                  {cust.customer_code}
                </td>
                <td className="p-3 font-semibold">{cust.customer_name}</td>
                <td className="p-3 font-mono">{cust.business_number || "-"}</td>
                <td className="p-3">{cust.contact_person || "-"}</td>
                <td className="p-3">
                  <span className="px-2 py-0.5 text-[10px] font-semibold bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-300 rounded">
                    {cust.customer_grade}
                  </span>
                </td>
                <td className="p-3 text-[11px] text-neutral-500 font-mono">
                  {cust.retention_until ? String(cust.retention_until).slice(0, 10) : t("5년 법정보관")}
                </td>
                <td className="p-3">
                  <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 rounded">
                    {cust.status}
                  </span>
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
