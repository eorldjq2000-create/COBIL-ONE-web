"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { maskPhoneNumber, maskEmail } from "@/lib/security/masking";

interface CrmLeadsTabProps {
  leads: any[];
}

export function CrmLeadsTab({ leads }: CrmLeadsTabProps) {
  const { t } = useLanguage();

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden shadow-sm">
      <table className="w-full text-left text-xs">
        <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300">
          <tr>
            <th className="p-3">{t("리드 번호")}</th>
            <th className="p-3">{t("기업명")}</th>
            <th className="p-3">{t("담당자")}</th>
            <th className="p-3">{t("연락처")}</th>
            <th className="p-3">{t("관심 품목")}</th>
            <th className="p-3">{t("예상 예산")}</th>
            <th className="p-3">{t("상태")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {leads.length === 0 ? (
            <tr>
              <td colSpan={7} className="p-6 text-center text-neutral-400">
                {t("등록된 리드가 없습니다.")}
              </td>
            </tr>
          ) : (
            leads.map((lead) => (
              <tr key={lead.id} className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition">
                <td className="p-3 font-mono font-bold text-indigo-600 dark:text-indigo-400">
                  {lead.lead_number}
                </td>
                <td className="p-3 font-semibold">{lead.company_name}</td>
                <td className="p-3">{lead.contact_name}</td>
                <td className="p-3 font-mono">
                  {lead.contact_phone
                    ? maskPhoneNumber(lead.contact_phone)
                    : lead.contact_email
                    ? maskEmail(lead.contact_email)
                    : "-"}
                </td>
                <td className="p-3">{lead.interest_item || "-"}</td>
                <td className="p-3 font-mono font-semibold">
                  ₩{(lead.estimated_budget || 0).toLocaleString()}
                </td>
                <td className="p-3">
                  <span className="px-2 py-0.5 text-[10px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 rounded">
                    {lead.status}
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
