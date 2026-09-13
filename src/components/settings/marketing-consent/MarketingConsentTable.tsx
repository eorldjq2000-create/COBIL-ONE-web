"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { CheckCircle2, XCircle } from "lucide-react";
import { maskEmail } from "@/lib/security/masking";
import { MarketingConsentUser } from "./types";

interface MarketingConsentTableProps {
  loading: boolean;
  users: MarketingConsentUser[];
}

export function MarketingConsentTable({
  loading,
  users,
}: MarketingConsentTableProps) {
  const { t } = useLanguage();

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200/80 dark:border-neutral-800 rounded-2xl shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-neutral-50 dark:bg-neutral-950 border-b border-neutral-200/80 dark:border-neutral-800 text-[11px] font-bold text-neutral-400 uppercase tracking-wider">
              <th className="px-5 py-3.5">{t("성명")}</th>
              <th className="px-5 py-3.5">{t("로그인 이메일")}</th>
              <th className="px-5 py-3.5">{t("지점 / 직급")}</th>
              <th className="px-5 py-3.5 text-center">{t("마케팅 동의 상태")}</th>
              <th className="px-5 py-3.5 text-right">{t("동의 일시(KST)")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-200/60 dark:divide-neutral-800/60 text-xs font-medium">
            {loading ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-5 py-12 text-center text-neutral-400 font-bold"
                >
                  {t("마케팅 동의 명단을 불러오는 중...")}
                </td>
              </tr>
            ) : users.length === 0 ? (
              <tr>
                <td
                  colSpan={5}
                  className="px-5 py-12 text-center text-neutral-400 font-bold"
                >
                  {t("조회된 마케팅 동의자가 없습니다.")}
                </td>
              </tr>
            ) : (
              users.map((u) => {
                let consentDateStr = "-";
                if (u.marketing_consent_date) {
                  if (u.marketing_consent_date.toDate) {
                    consentDateStr = u.marketing_consent_date
                      .toDate()
                      .toISOString()
                      .replace("T", " ")
                      .slice(0, 16);
                  } else if (typeof u.marketing_consent_date === "string") {
                    consentDateStr = u.marketing_consent_date
                      .replace("T", " ")
                      .slice(0, 16);
                  }
                }

                return (
                  <tr
                    key={u.uid}
                    className="hover:bg-neutral-50/80 dark:hover:bg-neutral-850/50 transition-colors"
                  >
                    <td className="px-5 py-3.5 font-bold text-neutral-900 dark:text-white">
                      {u.user_name}
                    </td>
                    <td className="px-5 py-3.5 text-neutral-600 dark:text-neutral-300 font-mono text-[11px]">
                      {u.email ? maskEmail(u.email) : "-"}
                    </td>
                    <td className="px-5 py-3.5 text-neutral-500">
                      <span className="font-semibold text-neutral-700 dark:text-neutral-300">
                        {u.branch}
                      </span>{" "}
                      / {u.rank}
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      {u.marketing_consent ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 font-bold text-[11px] rounded-full border border-emerald-200/60 dark:border-emerald-800/50">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {t("동의 완료")}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-neutral-100 text-neutral-500 dark:bg-neutral-800 dark:text-neutral-400 font-semibold text-[11px] rounded-full">
                          <XCircle className="w-3.5 h-3.5" />
                          {t("미동의")}
                        </span>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-[11px] text-neutral-500">
                      {consentDateStr}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
