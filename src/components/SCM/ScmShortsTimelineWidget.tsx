"use client";

import React from "react";
import { CheckCircle2, Truck, PackageCheck, AlertTriangle } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

export default function ScmShortsTimelineWidget() {
  const { t } = useLanguage();

  const steps = [
    { title: t('sub.scm.estimates'), desc: "B2B 승인 완료 견적서발행", time: "10:00 AM", status: "COMPLETED", icon: CheckCircle2 },
    { title: t('sub.scm.inbound'), desc: "원자재 입고 100건 검수 합격", time: "01:30 PM", status: "COMPLETED", icon: PackageCheck },
    { title: t('sub.scm.shipments'), desc: "지점 간 출하 운송장 발급 완료", time: "03:45 PM", status: "IN_PROGRESS", icon: Truck },
    { title: t('sub.scm.claims'), desc: "하자 미발생 품질 검사 통과", time: "대기", status: "PENDING", icon: AlertTriangle }
  ];

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm">
      <h3 className="text-base font-extrabold text-neutral-900 dark:text-white mb-4">
        🚚 {t('SCM 물류 라이프사이클 타임라인')}
      </h3>
      <div className="space-y-4">
        {steps.map((step, idx) => {
          const Icon = step.icon;
          const isDone = step.status === "COMPLETED";
          const isCurrent = step.status === "IN_PROGRESS";

          return (
            <div key={idx} className="flex items-start gap-3.5 relative">
              {idx < steps.length - 1 && (
                <div className="absolute left-4 top-8 bottom-0 w-0.5 bg-neutral-200 dark:bg-neutral-800 -z-10" />
              )}
              <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                isDone ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400' :
                isCurrent ? 'bg-blue-100 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400 animate-pulse' :
                'bg-neutral-100 text-neutral-400 dark:bg-neutral-800'
              }`}>
                <Icon className="w-4 h-4" />
              </div>
              <div className="flex-1">
                <div className="flex justify-between items-center">
                  <h4 className="text-sm font-bold text-neutral-900 dark:text-white">{step.title}</h4>
                  <span className="text-xs text-neutral-400 font-medium">{step.time}</span>
                </div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">{step.desc}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
