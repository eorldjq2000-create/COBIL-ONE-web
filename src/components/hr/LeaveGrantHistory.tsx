"use client";

import React, { useId } from "react";
import { CalendarCheck2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatDaysAndHours, formatGrantBasis, type GrantView } from "@/hooks/hr/useLeaveBalance";

export function LeaveGrantHistory({ grants }: { grants: GrantView[] }) {
  const { t } = useLanguage();
  const titleId = useId();

  const statusLabel = (status: GrantView["status"]) => {
    switch (status) {
      case "FINAL":
        return t("확정");
      case "PROVISIONAL":
        return t("잠정");
      case "PROJECTED":
        return t("예정");
    }
  };

  return (
    <section
      aria-labelledby={titleId}
      className="mt-3 p-4 rounded-xl border border-gray-200 dark:border-neutral-800 bg-gray-50/60 dark:bg-neutral-900/60 space-y-3 text-xs"
    >
      <div className="flex items-center gap-2 font-bold text-gray-700 dark:text-gray-300">
        <CalendarCheck2 className="w-4 h-4 text-indigo-500" />
        <h3 id={titleId}>{t("부여 내역")}</h3>
      </div>

      {grants.length === 0 ? (
        <p className="text-gray-400 py-2 text-center">{t("아직 부여된 연차가 없습니다.")}</p>
      ) : (
        <ul className="divide-y divide-gray-200/70 dark:divide-neutral-800 space-y-1">
          {grants.map((grant, idx) => (
            <li
              key={`${grant.grant_date}-${grant.bucket}-${idx}`}
              className="pt-2 pb-1 flex flex-wrap items-center justify-between gap-2"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono tabular-nums text-gray-500 dark:text-neutral-400">
                  {grant.grant_date}
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[11px] font-bold ${
                    grant.bucket === "ANNUAL"
                      ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-400"
                      : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400"
                  }`}
                >
                  {grant.bucket === "ANNUAL" ? t("연차") : t("월차")}
                </span>
                <span className="font-bold text-neutral-900 dark:text-white font-mono tabular-nums">
                  +{formatDaysAndHours(grant.hours)}
                </span>
                <span className="text-gray-500 dark:text-neutral-400">{formatGrantBasis(grant.basis)}</span>
                <span className="px-1.5 py-0.5 rounded bg-gray-200/70 dark:bg-neutral-800 text-gray-700 dark:text-gray-300">
                  {statusLabel(grant.status)}
                </span>
                {grant.mismatch && (
                  <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                    {t("계산과 다름")}
                  </span>
                )}
              </div>
              <span className="text-gray-400 dark:text-neutral-500 font-mono tabular-nums text-[11px]">
                {t("사용 기간 끝")} {grant.expire_date}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
