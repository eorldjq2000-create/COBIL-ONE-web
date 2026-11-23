"use client";

import React, { useId } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import {
  formatDaysAndHours,
  hasProjected,
  type BucketBalance,
  type LeaveBalanceView,
} from "@/hooks/hr/useLeaveBalance";
import { LeaveGrantHistory } from "@/components/hr/LeaveGrantHistory";

function BalanceCard({
  title,
  bucket,
  projected,
}: {
  title: string;
  bucket: BucketBalance | null;
  projected: boolean;
}) {
  const { t } = useLanguage();
  const headingId = useId();
  const zero = formatDaysAndHours(0);
  const balanceHours = bucket ? bucket.balance_hours : 0;
  const periodText =
    bucket && bucket.period_start && bucket.period_end
      ? `${bucket.period_start} ~ ${bucket.period_end}`
      : "-";

  return (
    <section
      aria-labelledby={headingId}
      className="p-4 rounded-xl border border-gray-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 id={headingId} className="text-sm font-bold text-neutral-900 dark:text-white">
          {title}
        </h3>
        {projected && (
          <span className="px-2 py-0.5 rounded text-[11px] font-medium bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
            {t("예상 포함")}
          </span>
        )}
      </div>

      {projected && (
        <p className="text-xs text-amber-700 dark:text-amber-300">
          {t("예정 부여가 들어 있어 확정 전 값입니다. 출근율 판정에 따라 줄 수 있습니다.")}
        </p>
      )}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
        <div>
          <dt className="text-gray-500 dark:text-neutral-400">{t("남은 연차")}</dt>
          <dd className="font-bold text-neutral-900 dark:text-white tabular-nums flex items-center gap-1.5">
            <span>{formatDaysAndHours(balanceHours)}</span>
            {balanceHours < 0 && (
              <span className="px-1.5 py-0.5 rounded text-[11px] bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300">
                {t("부족")}
              </span>
            )}
          </dd>
        </div>
        <div>
          <dt className="text-gray-500 dark:text-neutral-400">{t("신청 가능")}</dt>
          <dd className="font-bold text-neutral-900 dark:text-white tabular-nums">
            {bucket ? formatDaysAndHours(bucket.available_hours) : zero}
          </dd>
        </div>
        <div>
          <dt className="text-gray-500 dark:text-neutral-400">{t("발생")}</dt>
          <dd className="tabular-nums text-gray-700 dark:text-gray-300">
            {bucket ? formatDaysAndHours(bucket.allocated_hours) : zero}
          </dd>
        </div>
        <div>
          <dt className="text-gray-500 dark:text-neutral-400">{t("조정")}</dt>
          <dd className="tabular-nums text-gray-700 dark:text-gray-300">
            {bucket ? formatDaysAndHours(bucket.adjusted_hours) : zero}
          </dd>
        </div>
        <div>
          <dt className="text-gray-500 dark:text-neutral-400">{t("사용")}</dt>
          <dd className="tabular-nums text-gray-700 dark:text-gray-300">
            {bucket ? formatDaysAndHours(bucket.used_hours) : zero}
          </dd>
        </div>
        <div>
          <dt className="text-gray-500 dark:text-neutral-400">{t("신청 대기")}</dt>
          <dd className="tabular-nums text-gray-700 dark:text-gray-300">
            {bucket ? formatDaysAndHours(bucket.pending_hours) : zero}
          </dd>
        </div>
        <div className="col-span-2">
          <dt className="text-gray-500 dark:text-neutral-400">{t("사용 기간")}</dt>
          <dd className="tabular-nums text-gray-700 dark:text-gray-300">{periodText}</dd>
        </div>
      </dl>
    </section>
  );
}

export function LeaveBalanceCards({
  view,
  admin = false,
}: {
  view: LeaveBalanceView;
  admin?: boolean;
}) {
  const { t } = useLanguage();
  const isOff = view.mode === "OFF" || (!view.annual && !view.monthly);

  return (
    <div className="space-y-3">
      {isOff ? (
        <p className="p-4 rounded-xl border border-gray-200 dark:border-neutral-800 text-sm text-gray-600 dark:text-gray-300">
          {t("회사가 연차 자동 계산을 켜지 않았습니다. 인사 담당에게 문의하세요.")}
        </p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          <BalanceCard
            title={t("연차")}
            bucket={view.annual}
            projected={hasProjected(view, "ANNUAL")}
          />
          <BalanceCard
            title={t("월차")}
            bucket={view.monthly}
            projected={hasProjected(view, "MONTHLY")}
          />
        </div>
      )}

      {view.contract_expired && (
        <p className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-300">
          {t("근로계약 종료일이 지났습니다. 계약 갱신이 입력되지 않으면 연차가 더 생기지 않습니다.")}
        </p>
      )}
      {view.mismatch && (
        <p className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-xs text-amber-800 dark:text-amber-300">
          {t("계산과 저장된 부여가 다른 항목이 있습니다. 인사 담당에게 확인하세요.")}
        </p>
      )}
      {view.holidays_unavailable && (
        <p className="p-3 rounded-lg bg-gray-100 dark:bg-neutral-800 text-xs text-gray-700 dark:text-gray-300">
          {t("공휴일 정보를 받지 못해 일부 값이 늦게 반영될 수 있습니다.")}
        </p>
      )}

      {admin && (
        <div className="flex flex-wrap items-center gap-3 text-xs text-gray-600 dark:text-gray-400">
          <span>
            {t("입사일")} <span className="font-mono tabular-nums">{view.hired_on}</span>
          </span>
          <span>
            {t("마지막 재직일")} <span className="font-mono tabular-nums">{view.last_day ?? "-"}</span>
          </span>
          {view.last_day_source === "CONTRACT" && <span>{t("근로계약 종료일 기준")}</span>}
          {view.last_day_source === "TERMINATED_ON" && <span>{t("퇴사일 기준")}</span>}
        </div>
      )}

      {!isOff && <LeaveGrantHistory grants={view.grants} />}
    </div>
  );
}
