"use client";

import React from "react";
import { UserCheck, Send, Loader2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { MboEvaluation } from "./types";

interface ManagerPendingSectionProps {
  managerPendingList: MboEvaluation[];
  inputs: Record<string, { score: number; comment: string }>;
  handleInputChange: (evalId: string, field: "score" | "comment", value: any) => void;
  handleSubmit: (evalId: string, action: "SUBMIT_SELF" | "SUBMIT_MANAGER" | "SUBMIT_EXECUTIVE") => void;
  submittingId: string | null;
}

export function ManagerPendingSection({
  managerPendingList,
  inputs,
  handleInputChange,
  handleSubmit,
  submittingId,
}: ManagerPendingSectionProps) {
  const { t } = useLanguage();

  return (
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

                <div className="p-2.5 bg-white dark:bg-neutral-900 rounded-lg border border-neutral-200 dark:border-neutral-800 text-[11px]">
                  <span className="font-bold text-indigo-600 dark:text-indigo-400">[자가평가]</span> 점수: <strong>{item.self_score}점</strong> | 코멘트: {item.self_comment || t("없음")}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-center">
                  <div className="space-y-1 md:col-span-1">
                    <label htmlFor="managerpendingsection-input-1" className="font-bold text-neutral-600 dark:text-neutral-300 block">{t("부서장 점수 (0-100)")}: {currentInput.score}점</label>
                    <input id="managerpendingsection-input-1"
                      type="range"
                      min="0"
                      max="100"
                      value={currentInput.score}
                      onChange={(e) => handleInputChange(item.id, "score", e.target.value)}
                      className="w-full accent-blue-600"
                    />
                  </div>
                  <div className="space-y-1 md:col-span-2">
                    <label htmlFor="managerpendingsection-input-2" className="font-bold text-neutral-600 dark:text-neutral-300 block">{t("부서장 평가 코멘트")}</label>
                    <input id="managerpendingsection-input-2"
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
  );
}
