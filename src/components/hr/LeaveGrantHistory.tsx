"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { LeaveMode, LeaveGrant } from "@/lib/hr/leaveEntitlement";
import { formatGrantBasis } from "@/hooks/hr/useLeaveBalance";
import { CalendarCheck2, Info } from "lucide-react";

interface LeaveGrantHistoryProps {
  grants: LeaveGrant[];
  mode: LeaveMode;
  joinDate: string | null;
  hireDateBasisTotal?: { annual_days: number; monthly_days: number };
}

export function LeaveGrantHistory({
  grants,
  mode,
  joinDate,
  hireDateBasisTotal,
}: LeaveGrantHistoryProps) {
  const { t } = useLanguage();

  const modeLabel =
    mode === "HIRE_DATE"
      ? t("입사일 기준")
      : mode === "FISCAL_JAN1"
      ? t("1월 1일 일괄")
      : t("자동계산 끄기");

  return (
    <div className="mt-3 p-4 rounded-xl border border-gray-200 dark:border-neutral-800 bg-gray-50/60 dark:bg-neutral-900/60 space-y-3 text-xs animate-in fade-in duration-150">
      <div className="flex items-center gap-2 font-bold text-gray-700 dark:text-gray-300">
        <CalendarCheck2 className="w-4 h-4 text-indigo-500" />
        <span>{t("법정 연차·월차 부여 내역")}</span>
      </div>

      {grants.length === 0 ? (
        <p className="text-gray-400 py-2 text-center">
          {t("현재 기준 유효한 법정 부여 내역이 없습니다.")}
        </p>
      ) : (
        <ul className="divide-y divide-gray-200/70 dark:divide-neutral-800 space-y-1">
          {grants.map((grant, idx) => {
            const bucketName = grant.bucket === "ANNUAL" ? t("연차") : t("월차");
            return (
              <li
                key={`${grant.grantDate}-${grant.bucket}-${idx}`}
                className="pt-2 pb-1 flex flex-wrap items-center justify-between gap-2"
              >
                <div className="flex items-center gap-2">
                  <span className="font-mono text-gray-500 dark:text-neutral-400">
                    {grant.grantDate}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[11px] font-bold ${
                      grant.bucket === "ANNUAL"
                        ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-400"
                        : "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-400"
                    }`}
                  >
                    {bucketName}
                  </span>
                  <span className="font-bold text-neutral-900 dark:text-white font-mono">
                    +{grant.days}{t("일")}
                  </span>
                  <span className="text-gray-500 dark:text-neutral-400">
                    {formatGrantBasis(grant.basis)}
                  </span>
                </div>
                <span className="text-gray-400 dark:text-neutral-500 font-mono text-[11px]">
                  ({grant.expireDate} {t("소멸")})
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <div className="pt-2 border-t border-gray-200 dark:border-neutral-800 text-[11px] text-gray-500 dark:text-neutral-400 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Info className="w-3.5 h-3.5 text-gray-400" />
          <span>
            {t("운영 방식")}: <strong className="text-gray-700 dark:text-gray-200">{modeLabel}</strong>
            {" · "}
            {t("입사일")}:{" "}
            <strong className="text-gray-700 dark:text-gray-200 font-mono">
              {joinDate || t("미등록")}
            </strong>
          </span>
        </div>
        {mode === "FISCAL_JAN1" && hireDateBasisTotal && (
          <span className="text-gray-400">
            {t("입사일 기준 누적 참고")}: {t("연차")} {hireDateBasisTotal.annual_days}{t("일")}{" "}
            · {t("월차")} {hireDateBasisTotal.monthly_days}{t("일")}
          </span>
        )}
      </div>
    </div>
  );
}
