"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Users, Settings, Loader2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";
import { toast } from "sonner";
import Link from "next/link";
import { MboEvaluation } from "./components/types";
import { SelfPendingSection } from "./components/SelfPendingSection";
import { ManagerPendingSection } from "./components/ManagerPendingSection";
import { ExecutivePendingSection } from "./components/ExecutivePendingSection";
import { CompletedSection } from "./components/CompletedSection";

export default function EnterpriseHrMboPage() {
  const { t } = useLanguage();
  const apiFetch = useApiClient();

  const [evaluations, setEvaluations] = useState<MboEvaluation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  // 입력 폼 상태 (eval_id -> { score, comment })
  const [inputs, setInputs] = useState<Record<string, { score: number; comment: string }>>({});

  const fetchEvaluations = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await apiFetch("/api/hr/mbo");
      if (res.ok) {
        const data = await res.json();
        setEvaluations(data.evaluations || []);
      } else {
        const err = await res.json();
        toast.error(err.error || t("MBO 평가 목록을 불러오지 못했습니다."));
      }
    } catch (err: any) {
      toast.error(err.message || t("MBO 평가 목록 조회 중 오류가 발생했습니다."));
    } finally {
      setIsLoading(false);
    }
  }, [apiFetch, t]);

  useEffect(() => {
    fetchEvaluations();
  }, [fetchEvaluations]);

  const handleInputChange = (evalId: string, field: "score" | "comment", value: any) => {
    setInputs((prev) => ({
      ...prev,
      [evalId]: {
        score: field === "score" ? Number(value) : prev[evalId]?.score ?? 80,
        comment: field === "comment" ? String(value) : prev[evalId]?.comment ?? "",
      },
    }));
  };

  const handleSubmit = async (evalId: string, action: "SUBMIT_SELF" | "SUBMIT_MANAGER" | "SUBMIT_EXECUTIVE") => {
    const input = inputs[evalId];
    const scoreKey = action === "SUBMIT_SELF" ? "self_score" : action === "SUBMIT_MANAGER" ? "manager_score" : "executive_score";
    const commentKey = action === "SUBMIT_SELF" ? "self_comment" : action === "SUBMIT_MANAGER" ? "manager_comment" : "executive_comment";

    const score = input?.score ?? 80;
    const comment = input?.comment ?? "";

    if (score < 0 || score > 100) {
      toast.error(t("점수는 0~100 사이이어야 합니다."));
      return;
    }

    setSubmittingId(evalId);
    try {
      const res = await apiFetch("/api/hr/mbo", {
        method: "POST",
        body: JSON.stringify({
          action,
          payload: {
            eval_id: evalId,
            [scoreKey]: score,
            [commentKey]: comment,
          },
        }),
      });

      if (!res.ok) {
        const err = await res.json();
        throw new Error(err.error || t("제출 실패"));
      }

      toast.success(t("성공적으로 제출되었습니다."));
      await fetchEvaluations();
    } catch (err: any) {
      toast.error(err.message || t("제출 중 오류가 발생했습니다."));
    } finally {
      setSubmittingId(null);
    }
  };

  const selfPendingList = evaluations.filter((e) => e.status === "SELF_PENDING");
  const managerPendingList = evaluations.filter((e) => e.status === "MANAGER_PENDING");
  const executivePendingList = evaluations.filter((e) => e.status === "EXECUTIVE_PENDING");
  const completedList = evaluations.filter((e) => e.status === "COMPLETED");

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px] text-neutral-400 gap-2 text-xs">
        <Loader2 className="w-5 h-5 animate-spin text-indigo-500" />
        <span>{t("MBO 평가 데이터를 불러오는 중...")}</span>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-6 text-slate-800 dark:text-white text-xs">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold flex items-center gap-2">
            <Users className="w-5 h-5 text-indigo-500" />
            {t("MBO 3단계 다면 고과 평가 워크플로우")}
          </h2>
          <p className="text-neutral-500 font-medium mt-0.5">
            {t("본인(30%) → 부서장(40%) → 임원(30%) 순차 제출 MBO 평가 시스템")}
          </p>
        </div>
        <Link
          href="/hr?tab=staff"
          className="px-3.5 py-2 bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-800 dark:hover:bg-neutral-700 text-neutral-700 dark:text-neutral-200 font-bold rounded-xl transition flex items-center gap-1.5"
        >
          <Settings className="w-4 h-4 text-indigo-500" />
          {t("평가기간 관리")}
        </Link>
      </div>

      <SelfPendingSection
        selfPendingList={selfPendingList}
        inputs={inputs}
        handleInputChange={handleInputChange}
        handleSubmit={handleSubmit}
        submittingId={submittingId}
      />

      <ManagerPendingSection
        managerPendingList={managerPendingList}
        inputs={inputs}
        handleInputChange={handleInputChange}
        handleSubmit={handleSubmit}
        submittingId={submittingId}
      />

      <ExecutivePendingSection
        executivePendingList={executivePendingList}
        inputs={inputs}
        handleInputChange={handleInputChange}
        handleSubmit={handleSubmit}
        submittingId={submittingId}
      />

      <CompletedSection completedList={completedList} />
    </div>
  );
}
