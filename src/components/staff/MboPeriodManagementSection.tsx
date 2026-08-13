"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";
import { Plus, Lock, Calendar, Loader2, Award, CheckCircle } from "lucide-react";
import { toast } from "sonner";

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

interface MboPeriodManagementSectionProps {
  isDirectorOrAbove: boolean;
}

export default function MboPeriodManagementSection({
  isDirectorOrAbove,
}: MboPeriodManagementSectionProps) {
  const { t } = useLanguage();
  const apiFetch = useApiClient();

  const [periods, setPeriods] = useState<MboPeriod[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [closingId, setClosingId] = useState<string | null>(null);

  // 모달 폼 상태
  const [showModal, setShowModal] = useState(false);
  const [periodName, setPeriodName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const fetchPeriods = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await apiFetch("/api/hr/mbo?type=PERIODS");
      if (res.ok) {
        const data = await res.json();
        setPeriods(data.periods || []);
      }
    } catch (err: any) {
      console.error("Fetch MBO periods error:", err);
    } finally {
      setIsLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    fetchPeriods();
  }, [fetchPeriods]);

  const handleCreatePeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!periodName.trim() || !startDate || !endDate) {
      toast.error(t("모든 필드를 입력하세요."));
      return;
    }

    setIsCreating(true);
    try {
      const res = await apiFetch("/api/hr/mbo", {
        method: "POST",
        body: JSON.stringify({
          action: "CREATE_PERIOD",
          payload: {
            name: periodName.trim(),
            start_date: startDate,
            end_date: endDate,
          },
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || t("평가기간 생성 실패"));
      }

      const data = await res.json();
      toast.success(t(`평가기간이 생성되었으며, 총 ${data.created_evaluations_count || 0}건의 평가 항목이 일괄 등록되었습니다.`));
      setShowModal(false);
      setPeriodName("");
      setStartDate("");
      setEndDate("");
      await fetchPeriods();
    } catch (err: any) {
      toast.error(err.message || t("오류가 발생했습니다."));
    } finally {
      setIsCreating(false);
    }
  };

  const handleClosePeriod = async (periodId: string, name: string) => {
    if (!confirm(t(`'${name}' 평가기간을 정말 마감하시겠습니까?`))) {
      return;
    }

    setClosingId(periodId);
    try {
      const res = await apiFetch("/api/hr/mbo", {
        method: "POST",
        body: JSON.stringify({
          action: "CLOSE_PERIOD",
          payload: { period_id: periodId },
        }),
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData.error || t("평가기간 마감 실패"));
      }

      toast.success(t("평가기간이 마감 처리되었습니다."));
      await fetchPeriods();
    } catch (err: any) {
      toast.error(err.message || t("오류가 발생했습니다."));
    } finally {
      setClosingId(null);
    }
  };

  if (!isDirectorOrAbove) {
    return (
      <div className="p-4 border border-neutral-200 dark:border-neutral-800 rounded-xl text-center text-xs text-neutral-400">
        {t("평가기간 관리 권한이 없습니다. (이사 이상/master만 가능)")}
      </div>
    );
  }

  return (
    <div className="border border-neutral-200 dark:border-neutral-800 rounded-xl overflow-hidden bg-white dark:bg-neutral-900">
      <div className="flex items-center justify-between px-5 py-4 bg-neutral-50 dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800">
        <div className="flex items-center gap-2">
          <Award className="w-4 h-4 text-purple-500" />
          <span className="font-bold text-sm text-neutral-900 dark:text-white">
            {t("MBO 평가기간 관리")}
          </span>
          <span className="px-2 py-0.5 text-[10px] font-bold bg-purple-50 dark:bg-purple-900/30 text-purple-600 dark:text-purple-400 rounded-full border border-purple-100 dark:border-purple-800">
            {periods.length} {t("개 기간")}
          </span>
        </div>

        <button
          onClick={() => setShowModal(true)}
          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold bg-purple-600 hover:bg-purple-700 text-white rounded-lg transition-colors shadow-sm"
        >
          <Plus className="w-3.5 h-3.5" />
          {t("새 평가기간 열기")}
        </button>
      </div>

      <div className="p-5">
        {isLoading ? (
          <div className="flex items-center justify-center py-6 text-neutral-400 gap-2 text-xs">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>{t("평가기간 로딩 중...")}</span>
          </div>
        ) : periods.length === 0 ? (
          <div className="py-6 text-center text-xs text-neutral-400">
            {t("등록된 MBO 평가기간이 없습니다. 새로운 평가기간을 열어주세요.")}
          </div>
        ) : (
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
                      onClick={() => handleClosePeriod(period.id, period.name)}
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
        )}
      </div>

      {/* 모달: 새 평가기간 개설 */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl p-5 w-full max-w-md space-y-4 shadow-xl">
            <h3 className="font-extrabold text-base text-neutral-900 dark:text-white">
              {t("새 MBO 평가기간 열기")}
            </h3>
            <p className="text-xs text-neutral-500">
              {t("평가기간을 신규 개설하면 전사 임직원 × 소속부서별 MBO 평가 항목이 즉시 생성됩니다.")}
            </p>

            <form onSubmit={handleCreatePeriod} className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs font-bold text-neutral-600 dark:text-neutral-400">
                  {t("평가기간 명칭")}
                </label>
                <input
                  type="text"
                  required
                  placeholder={t("예: 2026년 상반기 정기 MBO 평가")}
                  value={periodName}
                  onChange={(e) => setPeriodName(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 font-medium focus:ring-2 focus:ring-purple-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs font-bold text-neutral-600 dark:text-neutral-400">
                    {t("시작일")}
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full text-xs p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 font-medium"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs font-bold text-neutral-600 dark:text-neutral-400">
                    {t("종료일")}
                  </label>
                  <input
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full text-xs p-2.5 rounded-lg border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 font-medium"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-3.5 py-2 text-xs font-bold text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 rounded-lg transition-colors"
                >
                  {t("취소")}
                </button>
                <button
                  type="submit"
                  disabled={isCreating}
                  className="px-4 py-2 text-xs font-bold bg-purple-600 hover:bg-purple-700 disabled:opacity-50 text-white rounded-lg transition-colors flex items-center gap-1.5"
                >
                  {isCreating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {t("열기 및 평가 일괄생성")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
