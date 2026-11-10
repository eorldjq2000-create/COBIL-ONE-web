"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";
import { Plus, Award } from "lucide-react";
import { toast } from "sonner";
import { useConfirm } from "@/components/common/confirm/useConfirm";
import MboPeriodCreateModal from "./mbo/MboPeriodCreateModal";
import MboPeriodList, { MboPeriod } from "./mbo/MboPeriodList";

export type { MboPeriod };

interface MboPeriodManagementSectionProps {
  isDirectorOrAbove: boolean;
}

export default function MboPeriodManagementSection({
  isDirectorOrAbove,
}: MboPeriodManagementSectionProps) {
  const { t } = useLanguage();
  const confirm = useConfirm();
  const apiFetch = useApiClient();

  const [periods, setPeriods] = useState<MboPeriod[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isCreating, setIsCreating] = useState(false);
  const [closingId, setClosingId] = useState<string | null>(null);

  const [showModal, setShowModal] = useState(false);
  const [periodName, setPeriodName] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const fetchPeriods = useCallback(async () => {
    setIsLoading(true);
    try {
      let res = await apiFetch("/api/v2/r/evaluation-cycles?limit=200");
      if (res.ok) {
        const data = await res.json();
        setPeriods((data.rows || []).map((r: any) => ({
          id: r.id,
          name: r.name,
          start_date: r.starts_on || r.start_date,
          end_date: r.ends_on || r.end_date,
          status: r.status || "ACTIVE",
          evaluations_count: r.evaluations_count ?? 0,
        })));
      } else {
        const legacyRes = await apiFetch("/api/hr/mbo?type=PERIODS");
        if (legacyRes.ok) setPeriods((await legacyRes.json()).periods || []);
      }
    } catch (err: any) {
      console.error("Fetch MBO periods error:", err);
    } finally {
      setIsLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => { fetchPeriods(); }, [fetchPeriods]);

  const handleCreatePeriod = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!periodName.trim() || !startDate || !endDate) {
      toast.error(t("모든 필드를 입력하세요."));
      return;
    }
    setIsCreating(true);
    try {
      let res = await apiFetch("/api/v2/r/evaluation-cycles", {
        method: "POST",
        body: JSON.stringify({ name: periodName.trim(), starts_on: startDate, ends_on: endDate }),
      });
      if (!res.ok) {
        res = await apiFetch("/api/hr/mbo", {
          method: "POST",
          body: JSON.stringify({ action: "CREATE_PERIOD", payload: { name: periodName.trim(), start_date: startDate, end_date: endDate } }),
        });
      }
      if (!res.ok) throw new Error((await res.json()).error || t("평가기간 생성 실패"));
      toast.success(t("평가기간이 성공적으로 생성되었습니다."));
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
    if (!(await confirm({ message: t("'{name}' 평가기간을 정말 마감하시겠습니까?").replace('{name}', name), danger: true }))) return;
    setClosingId(periodId);
    try {
      let res = await apiFetch(`/api/v2/r/evaluation-cycles/${periodId}/transition`, {
        method: "POST",
        body: JSON.stringify({ from: "ACTIVE", to: "CLOSED" }),
      });
      if (!res.ok) {
        res = await apiFetch("/api/hr/mbo", {
          method: "POST",
          body: JSON.stringify({ action: "CLOSE_PERIOD", payload: { period_id: periodId } }),
        });
      }
      if (!res.ok) throw new Error((await res.json()).error || t("평가기간 마감 실패"));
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
          <span className="font-bold text-sm text-neutral-900 dark:text-white">{t("MBO 평가기간 관리")}</span>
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
        <MboPeriodList periods={periods} isLoading={isLoading} closingId={closingId} onClosePeriod={handleClosePeriod} />
      </div>

      <MboPeriodCreateModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        onSubmit={handleCreatePeriod}
        periodName={periodName}
        setPeriodName={setPeriodName}
        startDate={startDate}
        setStartDate={setStartDate}
        endDate={endDate}
        setEndDate={setEndDate}
        isCreating={isCreating}
      />
    </div>
  );
}
