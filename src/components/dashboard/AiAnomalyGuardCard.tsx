"use client";

import React from "react";
import { ShieldAlert, AlertTriangle, CheckCircle2, TrendingDown } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";

interface AnomalyItem {
  id: string;
  type: "expense" | "inventory" | "approval";
  title: string;
  desc: string;
  severity: "high" | "medium" | "low";
  timestamp: string;
}

interface AiAnomalyGuardCardProps {
  anomalies?: AnomalyItem[];
}

export default function AiAnomalyGuardCard({ anomalies = [] }: AiAnomalyGuardCardProps) {
  const { t } = useLanguage();

  const defaultAnomalies: AnomalyItem[] = [
    {
      id: "anom-1",
      type: "expense",
      title: "야간/휴일 이상 결제 감지",
      desc: "2026-07-20 23:40 법인카드 ₩420,000 승인 (평소 대비 3.2배 높음)",
      severity: "high",
      timestamp: "10분 전"
    },
    {
      id: "anom-2",
      type: "inventory",
      title: "1번 창고 자재 로스율 급증 경고",
      desc: "A01 자재 수불 대비 실물 차이 -18% (이상 부족 감지)",
      severity: "medium",
      timestamp: "30분 전"
    }
  ];

  const items = anomalies.length > 0 ? anomalies : defaultAnomalies;

  return (
    <div className="p-5 rounded-2xl bg-gradient-to-br from-amber-50/70 via-orange-50/40 to-amber-50/70 dark:from-amber-950/20 dark:via-neutral-900 dark:to-amber-950/20 border border-amber-200/60 dark:border-amber-900/40 space-y-4 shadow-sm">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="p-2 bg-amber-500 text-white rounded-xl shadow-sm">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-extrabold text-sm text-neutral-900 dark:text-white">
              {t('AI 이상징후 자동 감사 (Fraud & Anomaly Guard)')}
            </h3>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 font-medium">
              {t('백그라운드에서 지출/영수증 및 재고 로스율 이상 포인트를 실시간 감지합니다.')}
            </p>
          </div>
        </div>
        <span className="px-2.5 py-1 bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 rounded-full text-xs font-black">
          {t('실시간 모니터링 중')}
        </span>
      </div>

      <div className="space-y-2">
        {items.map((item) => (
          <div key={item.id} className="p-3 bg-white dark:bg-neutral-900 rounded-xl border border-amber-100 dark:border-neutral-800 flex items-start justify-between gap-3 text-xs">
            <div className="flex items-start gap-2.5">
              {item.severity === "high" ? (
                <AlertTriangle className="w-4 h-4 text-red-500 shrink-0 mt-0.5" />
              ) : (
                <TrendingDown className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
              )}
              <div>
                <span className="font-extrabold text-neutral-850 dark:text-neutral-100 block">{t(item.title)}</span>
                <span className="text-neutral-500 dark:text-neutral-400 text-[11px] leading-tight block mt-0.5">{t(item.desc)}</span>
              </div>
            </div>
            <span className="text-[10px] text-neutral-400 shrink-0 font-medium">{item.timestamp}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
