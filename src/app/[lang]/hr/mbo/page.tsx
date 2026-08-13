"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Users, Award, CheckCircle2, Clock, Send, ShieldCheck, UserCheck, Settings, Loader2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useApiClient } from "@/lib/apiClient";
import { toast } from "sonner";
import Link from "next/link";

interface MboEvaluation {
  id: string;
  period_id: string;
  period_name: string;
  employee_uid: string;
  employee_name: string;
  dept_id: string;
  dept_name: string;
  branch: string;
  head_uid: string | null;
  executive_uid: string | null;
  status: "SELF_PENDING" | "MANAGER_PENDING" | "EXECUTIVE_PENDING" | "COMPLETED";
  self_score: number | null;
  self_comment: string | null;
  self_submitted_at: string | null;
  manager_score: number | null;
  manager_comment: string | null;
  manager_submitted_at: string | null;
  manager_actual_uid: string | null;
  executive_score: number | null;
  executive_comment: string | null;
  executive_submitted_at: string | null;
  executive_actual_uid: string | null;
  weighted_total_score: number | null;
  grade: "S" | "A" | "B" | "C" | "D" | null;
  created_at: string;
}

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

  // 구분: 자가평가 대상, 부서장 검토 대상, 임원 검토 대상, 완료 항목
  const selfPendingList = evaluations.filter((e) => e.status === "SELF_PENDING");
  const managerPendingList = evaluations.filter((e) => e.status === "MANAGER_PENDING");
  const executivePendingList = evaluations.filter((e) => e.status === "EXECUTIVE_PENDING");
  const completedList = evaluations.filter((e) => e.status === "COMPLETED");

  const getGradeBadge = (grade: string | null) => {
    if (!grade) return null;
    let colorClass = "bg-neutral-200 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300";
    if (grade === "S") colorClass = "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-300 dark:border-amber-800";
    else if (grade === "A") colorClass = "bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300 border border-indigo-300 dark:border-indigo-800";
    else if (grade === "B") colorClass = "bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-300 border border-blue-300 dark:border-blue-800";
    else if (grade === "C") colorClass = "bg-orange-100 text-orange-700 dark:bg-orange-950 dark:text-orange-300 border border-orange-300 dark:border-orange-800";
    else if (grade === "D") colorClass = "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300 border border-rose-300 dark:border-rose-800";

    return <span className={`px-2.5 py-1 text-xs font-bold rounded-lg ${colorClass}`}>{grade} {t("등급")}</span>;
  };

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
      {/* 헤더 */}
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

      {/* 1. 자가 평가 대기 목록 */}
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 space-y-4 shadow-xs">
        <h3 className="font-bold text-sm flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400">
          <Clock className="w-4 h-4" /> {t("내가 제출할 자가평가 항목")} ({selfPendingList.length})
        </h3>
        {selfPendingList.length === 0 ? (
          <p className="text-neutral-400 py-3 text-center italic">{t("대기 중인 자가평가 항목이 없습니다.")}</p>
        ) : (
          <div className="space-y-3">
            {selfPendingList.map((item) => {
              const currentInput = inputs[item.id] || { score: 80, comment: "" };
              return (
                <div key={item.id} className="p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl space-y-3 border border-neutral-200 dark:border-neutral-700">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-extrabold text-sm">{item.employee_name}</span>
                      <span className="ml-2 text-neutral-400">[{item.dept_name} / {item.branch}]</span>
                      <span className="ml-2 text-[10px] px-2 py-0.5 bg-indigo-50 dark:bg-indigo-950 text-indigo-600 dark:text-indigo-400 rounded font-semibold">
                        {item.period_name}
                      </span>
                    </div>
                    <span className="text-[11px] text-amber-600 dark:text-amber-400 font-bold">{t("자가평가 제출 대기")}</span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-center">
                    <div className="space-y-1 md:col-span-1">
                      <label className="font-bold text-neutral-600 dark:text-neutral-300 block">{t("자가 점수 (0-100)")}: {currentInput.score}점</label>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={currentInput.score}
                        onChange={(e) => handleInputChange(item.id, "score", e.target.value)}
                        className="w-full accent-indigo-600"
                      />
                    </div>
                    <div className="space-y-1 md:col-span-2">
                      <label className="font-bold text-neutral-600 dark:text-neutral-300 block">{t("자가 평가 코멘트")}</label>
                      <input
                        type="text"
                        placeholder={t("주요 성과 및 스스로에 대한 평가를 적어주세요.")}
                        value={currentInput.comment}
                        onChange={(e) => handleInputChange(item.id, "comment", e.target.value)}
                        className="w-full p-2 text-xs rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900"
                      />
                    </div>
                    <div className="flex items-end justify-end md:col-span-1">
                      <button
                        onClick={() => handleSubmit(item.id, "SUBMIT_SELF")}
                        disabled={submittingId === item.id}
                        className="w-full md:w-auto px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition flex items-center justify-center gap-1.5"
                      >
                        {submittingId === item.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                        {t("자가평가 제출")}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 2. 부서장 검토 대기 목록 */}
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 space-y-4 shadow-xs">
        <h3 className="font-bold text-sm flex items-center gap-1.5 text-blue-600 dark:text-blue-400">
          <UserCheck className="w-4 h-4" /> {t("내가 부서장으로 검토할 항목")} ({managerPendingList.length})
        </h3>
        {managerPendingList.length === 0 ? (
          <p className="text-neutral-400 py-3 text-center italic">{t("대기 중인 부서장 검토 항목이 없습니다.")}</p>
        ) : (
          <div className="space-y-3">
            {managerPendingList.map((item) => {
              const currentInput = inputs[item.id] || { score: 80, comment: "" };
              return (
                <div key={item.id} className="p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl space-y-3 border border-neutral-200 dark:border-neutral-700">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-extrabold text-sm">{item.employee_name}</span>
                      <span className="ml-2 text-neutral-400">[{item.dept_name} / {item.branch}]</span>
                      <span className="ml-2 text-[10px] px-2 py-0.5 bg-blue-50 dark:bg-blue-950 text-blue-600 dark:text-blue-400 rounded font-semibold">
                        {item.period_name}
                      </span>
                    </div>
                    <span className="text-[11px] text-blue-600 dark:text-blue-400 font-bold">{t("부서장 평가 제출 대기")}</span>
                  </div>

                  {/* 참고: 대상자 자가평가 결과 */}
                  <div className="p-2.5 bg-white dark:bg-neutral-900 rounded-lg border border-neutral-200 dark:border-neutral-800 text-[11px]">
                    <span className="font-bold text-indigo-600 dark:text-indigo-400">[자가평가]</span> 점수: <strong>{item.self_score}점</strong> | 코멘트: {item.self_comment || t("없음")}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-center">
                    <div className="space-y-1 md:col-span-1">
                      <label className="font-bold text-neutral-600 dark:text-neutral-300 block">{t("부서장 점수 (0-100)")}: {currentInput.score}점</label>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={currentInput.score}
                        onChange={(e) => handleInputChange(item.id, "score", e.target.value)}
                        className="w-full accent-blue-600"
                      />
                    </div>
                    <div className="space-y-1 md:col-span-2">
                      <label className="font-bold text-neutral-600 dark:text-neutral-300 block">{t("부서장 평가 코멘트")}</label>
                      <input
                        type="text"
                        placeholder={t("부서장 평가 의견을 적어주세요.")}
                        value={currentInput.comment}
                        onChange={(e) => handleInputChange(item.id, "comment", e.target.value)}
                        className="w-full p-2 text-xs rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900"
                      />
                    </div>
                    <div className="flex items-end justify-end md:col-span-1">
                      <button
                        onClick={() => handleSubmit(item.id, "SUBMIT_MANAGER")}
                        disabled={submittingId === item.id}
                        className="w-full md:w-auto px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg transition flex items-center justify-center gap-1.5"
                      >
                        {submittingId === item.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                        {t("부서장평가 제출")}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 3. 임원 검토 대기 목록 */}
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 space-y-4 shadow-xs">
        <h3 className="font-bold text-sm flex items-center gap-1.5 text-purple-600 dark:text-purple-400">
          <ShieldCheck className="w-4 h-4" /> {t("내가 임원으로 검토할 항목")} ({executivePendingList.length})
        </h3>
        {executivePendingList.length === 0 ? (
          <p className="text-neutral-400 py-3 text-center italic">{t("대기 중인 임원 검토 항목이 없습니다.")}</p>
        ) : (
          <div className="space-y-3">
            {executivePendingList.map((item) => {
              const currentInput = inputs[item.id] || { score: 80, comment: "" };
              return (
                <div key={item.id} className="p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl space-y-3 border border-neutral-200 dark:border-neutral-700">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="font-extrabold text-sm">{item.employee_name}</span>
                      <span className="ml-2 text-neutral-400">[{item.dept_name} / {item.branch}]</span>
                      <span className="ml-2 text-[10px] px-2 py-0.5 bg-purple-50 dark:bg-purple-950 text-purple-600 dark:text-purple-400 rounded font-semibold">
                        {item.period_name}
                      </span>
                    </div>
                    <span className="text-[11px] text-purple-600 dark:text-purple-400 font-bold">{t("임원 평가 제출 대기")}</span>
                  </div>

                  {/* 참고: 자가 + 부서장 평가 결과 */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-[11px]">
                    <div className="p-2 bg-white dark:bg-neutral-900 rounded-lg border border-neutral-200 dark:border-neutral-800">
                      <span className="font-bold text-indigo-600 dark:text-indigo-400">[자가]</span> 점수: <strong>{item.self_score}점</strong> | {item.self_comment || t("코멘트 없음")}
                    </div>
                    <div className="p-2 bg-white dark:bg-neutral-900 rounded-lg border border-neutral-200 dark:border-neutral-800">
                      <span className="font-bold text-blue-600 dark:text-blue-400">[부서장]</span> 점수: <strong>{item.manager_score}점</strong> | {item.manager_comment || t("코멘트 없음")}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-center">
                    <div className="space-y-1 md:col-span-1">
                      <label className="font-bold text-neutral-600 dark:text-neutral-300 block">{t("임원 점수 (0-100)")}: {currentInput.score}점</label>
                      <input
                        type="range"
                        min="0"
                        max="100"
                        value={currentInput.score}
                        onChange={(e) => handleInputChange(item.id, "score", e.target.value)}
                        className="w-full accent-purple-600"
                      />
                    </div>
                    <div className="space-y-1 md:col-span-2">
                      <label className="font-bold text-neutral-600 dark:text-neutral-300 block">{t("임원 최종 코멘트")}</label>
                      <input
                        type="text"
                        placeholder={t("임원 최종 평가 의견을 적어주세요.")}
                        value={currentInput.comment}
                        onChange={(e) => handleInputChange(item.id, "comment", e.target.value)}
                        className="w-full p-2 text-xs rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900"
                      />
                    </div>
                    <div className="flex items-end justify-end md:col-span-1">
                      <button
                        onClick={() => handleSubmit(item.id, "SUBMIT_EXECUTIVE")}
                        disabled={submittingId === item.id}
                        className="w-full md:w-auto px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold rounded-lg transition flex items-center justify-center gap-1.5"
                      >
                        {submittingId === item.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Award className="w-3.5 h-3.5" />}
                        {t("최종 승인 및 등급 확정")}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. 완료된 MBO 평가 결과 */}
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-2xl border border-neutral-200/70 dark:border-neutral-800 space-y-4 shadow-xs">
        <h3 className="font-bold text-sm flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
          <CheckCircle2 className="w-4 h-4" /> {t("완료된 평가 결과")} ({completedList.length})
        </h3>
        {completedList.length === 0 ? (
          <p className="text-neutral-400 py-3 text-center italic">{t("완료된 평가 결과가 아직 없습니다.")}</p>
        ) : (
          <div className="space-y-2">
            {completedList.map((res) => (
              <div key={res.id} className="p-4 bg-neutral-50 dark:bg-neutral-800/50 rounded-xl flex flex-col md:flex-row items-start md:items-center justify-between gap-3 border border-neutral-200 dark:border-neutral-700">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="font-extrabold text-neutral-900 dark:text-neutral-100 text-sm">{res.employee_name}</span>
                    <span className="text-neutral-400 font-medium">[{res.dept_name} / {res.branch}]</span>
                    {getGradeBadge(res.grade)}
                  </div>
                  <div className="flex flex-wrap items-center gap-3 text-neutral-500 text-[11px]">
                    <span>{t("자가")}: <strong>{res.self_score}점</strong></span>
                    <span>•</span>
                    <span>{t("부서장")}: <strong>{res.manager_score}점</strong></span>
                    <span>•</span>
                    <span>{t("임원")}: <strong>{res.executive_score}점</strong></span>
                  </div>
                </div>
                <div className="flex items-center gap-3">
                  <div className="text-right">
                    <span className="text-[10px] text-neutral-400 block font-medium">{t("가중 총점 (30:40:30)")}</span>
                    <span className="font-extrabold font-mono text-base text-indigo-600 dark:text-indigo-400">
                      {res.weighted_total_score} {t("점")}
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
