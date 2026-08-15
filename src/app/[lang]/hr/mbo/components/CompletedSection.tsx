"use client";

import React from "react";
import { CheckCircle2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { MboEvaluation } from "./types";
import { GradeBadge } from "./GradeBadge";

interface CompletedSectionProps {
  completedList: MboEvaluation[];
}

export function CompletedSection({ completedList }: CompletedSectionProps) {
  const { t } = useLanguage();

  return (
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
                  <GradeBadge grade={res.grade} />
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
  );
}
