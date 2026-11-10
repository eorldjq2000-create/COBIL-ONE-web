"use client";

import React from "react";
import { CheckCircle2, Clock, XCircle, User } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { formatKstDate } from "@/lib/kst";

export interface ApprovalStep {
  step: number;
  approver_name: string;
  approver_rank?: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "SKIPPED" | "ACTIVE" | "WAITING";
  processed_at?: string;
  comment?: string;
}

interface ApprovalTimelineWidgetProps {
  steps?: ApprovalStep[];
  currentStepIndex?: number;
  drafterName?: string;
  created_at?: string;
}

export default function ApprovalTimelineWidget({
  steps = [],
  currentStepIndex = 0,
  drafterName = "",
  created_at = ""
}: ApprovalTimelineWidgetProps) {
  const { t } = useLanguage();

  return (
    <div className="w-full space-y-4">
      <div className="flex items-center justify-between border-b border-gray-100 dark:border-neutral-800 pb-2">
        <h4 className="text-sm font-bold text-gray-900 dark:text-white flex items-center gap-1.5">
          <Clock className="w-4 h-4 text-indigo-500" />
          {t('app.approvalTimelineTitle') || "결재 실시간 진행 위치 타임라인"}
        </h4>
        <span className="text-xs text-gray-400">
          {t('app.drafter') || "기안자"}: {drafterName || t('미지정')} ({formatKstDate(created_at) || "-"})
        </span>
      </div>

      {/* 수직 타임라인 트랙 */}
      <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-gray-200 dark:before:bg-neutral-800">
        {steps.map((stepItem, idx) => {
          const isCurrent = idx === currentStepIndex && (stepItem.status === "PENDING" || stepItem.status === "ACTIVE");
          const isApproved = stepItem.status === "APPROVED";
          const isRejected = stepItem.status === "REJECTED";
          const isSkipped = stepItem.status === "SKIPPED";

          return (
            <div key={idx} className="relative flex items-start justify-between gap-3 group">
              {/* 단계 아이콘 뱃지 */}
              <div
                className={`absolute -left-6 top-0.5 w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold ring-4 ring-white dark:ring-neutral-900 transition ${
                  isApproved
                    ? "bg-emerald-500 text-white"
                    : isRejected
                    ? "bg-rose-500 text-white"
                    : isCurrent
                    ? "bg-indigo-600 text-white animate-pulse"
                    : "bg-gray-200 dark:bg-neutral-700 text-gray-500"
                }`}
              >
                {isApproved ? (
                  <CheckCircle2 className="w-3.5 h-3.5" />
                ) : isRejected ? (
                  <XCircle className="w-3.5 h-3.5" />
                ) : (
                  stepItem.step
                )}
              </div>

              {/* 결재 단계 세부 정보 */}
              <div className="flex-1 bg-gray-50 dark:bg-neutral-800/50 p-3 rounded-lg border border-gray-100 dark:border-neutral-800">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-bold text-xs text-gray-800 dark:text-gray-200">
                    <User className="w-3.5 h-3.5 text-gray-400" />
                    {stepItem.approver_name} {stepItem.approver_rank && `(${stepItem.approver_rank})`}
                  </div>
                  <span
                    className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                      isApproved
                        ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
                        : isRejected
                        ? "bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300"
                        : isSkipped
                        ? "bg-gray-150 text-gray-500 dark:bg-neutral-800 dark:text-gray-400"
                        : isCurrent
                        ? "bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300"
                        : "bg-gray-200 text-gray-600 dark:bg-neutral-700 dark:text-gray-400"
                    }`}
                  >
                    {isApproved
                      ? t('app.statusApproved') || "승인 완료"
                      : isRejected
                      ? t('app.statusRejected') || "반려"
                      : isSkipped
                      ? t('app.statusSkipped') || "건너뜀"
                      : isCurrent
                      ? t('app.statusCurrentPending') || "현재 결재 대기중"
                      : t('app.statusWaiting') || "대기"}
                  </span>
                </div>

                {stepItem.processed_at && (
                  <p className="text-[10px] text-gray-400 mt-1">
                    {t('app.processedTime') || "처리 시각"}: {stepItem.processed_at}
                  </p>
                )}

                {stepItem.comment && (
                  <div className="mt-2 text-xs bg-white dark:bg-neutral-900 p-2 rounded border border-gray-100 dark:border-neutral-800 text-gray-600 dark:text-gray-300 italic">
                    "{stepItem.comment}"
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
