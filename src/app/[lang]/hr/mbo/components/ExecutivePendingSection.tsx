"use client";

import React from "react";
import { ShieldCheck, Award, Loader2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { MboEvaluation } from "./types";

interface ExecutivePendingSectionProps {
  executivePendingList: MboEvaluation[];
  inputs: Record<string, { score: number; comment: string }>;
  handleInputChange: (evalId: string, field: "score" | "comment", value: any) => void;
  handleSubmit: (evalId: string, action: "SUBMIT_SELF" | "SUBMIT_MANAGER" | "SUBMIT_EXECUTIVE") => void;
  submittingId: string | null;
}

export function ExecutivePendingSection({
  executivePendingList,
  inputs,
  handleInputChange,
  handleSubmit,
  submittingId,
}: ExecutivePendingSectionProps) {
  const { t } = useLanguage();

  return (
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
                    <label htmlFor="executivependingsection-input-1" className="font-bold text-neutral-600 dark:text-neutral-300 block">{t("임원 점수 (0-100)")}: {currentInput.score}점</label>
                    <input id="executivependingsection-input-1"
                      type="range"
                      min="0"
                      max="100"
                      value={currentInput.score}
                      onChange={(e) => handleInputChange(item.id, "score", e.target.value)}
                      className="w-full accent-purple-600"
                    />
                  </div>
                  <div className="space-y-1 md:col-span-2">
                    <label htmlFor="executivependingsection-input-2" className="font-bold text-neutral-600 dark:text-neutral-300 block">{t("임원 최종 코멘트")}</label>
                    <input id="executivependingsection-input-2"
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
  );
}
