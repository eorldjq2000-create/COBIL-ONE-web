import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { Lock, Calendar, Loader2, CheckCircle } from "lucide-react";

export interface MboPeriod {
  id: string;
  name: string;
  status: "OPEN" | "CLOSED";
  start_date: string;
  end_date: string;
  created_by?: string;
  created_at?: string;
  closed_at?: string;
}

interface MboPeriodListProps {
  periods: MboPeriod[];
  isLoading: boolean;
  closingId: string | null;
  onClosePeriod: (periodId: string, name: string) => void;
}

export default function MboPeriodList({
  periods,
  isLoading,
  closingId,
  onClosePeriod,
}: MboPeriodListProps) {
  const { t } = useLanguage();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-6 text-neutral-400 gap-2 text-xs">
        <Loader2 className="w-4 h-4 animate-spin" />
        <span>{t("평가기간 로딩 중...")}</span>
      </div>
    );
  }

  if (periods.length === 0) {
    return (
      <div className="py-6 text-center text-xs text-neutral-400">
        {t("등록된 MBO 평가기간이 없습니다. 새로운 평가기간을 열어주세요.")}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {periods.map((period) => (
        <div
          key={period.id}
          className="p-4 border border-neutral-200 dark:border-neutral-800 rounded-xl flex items-center justify-between bg-white dark:bg-neutral-900"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="font-bold text-sm text-neutral-800 dark:text-neutral-100">
                {period.name}
              </span>
              <span
                className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${
                  period.status === "OPEN"
                    ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                    : "bg-neutral-200 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400"
                }`}
              >
                {period.status === "OPEN" ? t("진행중 (OPEN)") : t("마감됨 (CLOSED)")}
              </span>
            </div>
            <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
              <Calendar className="w-3.5 h-3.5 text-neutral-400" />
              <span>
                {period.start_date} ~ {period.end_date}
              </span>
            </div>
          </div>

          <div>
            {period.status === "OPEN" ? (
              <button
                onClick={() => onClosePeriod(period.id, period.name)}
                disabled={closingId === period.id}
                className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-amber-500 hover:bg-amber-600 text-white rounded-lg transition-colors shadow-sm disabled:opacity-50"
              >
                {closingId === period.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Lock className="w-3.5 h-3.5" />
                )}
                {t("마감하기")}
              </button>
            ) : (
              <span className="text-xs text-neutral-400 flex items-center gap-1 font-medium">
                <CheckCircle className="w-3.5 h-3.5 text-neutral-400" />
                {t("마감 완료")}
              </span>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
