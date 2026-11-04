"use client";

import React from "react";
import { useLanguage } from "@/contexts/LanguageContext";

interface CrmOpportunitiesTabProps {
  opportunities: any[];
  onAdvanceStage: (oppId: string, currentStage: string) => void;
}

export function CrmOpportunitiesTab({
  opportunities,
  onAdvanceStage,
}: CrmOpportunitiesTabProps) {
  const { t } = useLanguage();

  return (
    <div className="grid grid-cols-1 md:grid-cols-5 gap-3 flex-1 overflow-x-auto min-h-[500px]">
      {["LEAD", "QUALIFIED", "PROPOSAL", "NEGOTIATION", "WON"].map((stage) => {
        const stageOpps = opportunities.filter((o) => o.stage === stage);
        const stageLabels: Record<string, string> = {
          LEAD: t("1. 리드 접수"),
          QUALIFIED: t("2. 자격 검증"),
          PROPOSAL: t("3. 제안/견적"),
          NEGOTIATION: t("4. 계약 협상"),
          WON: t("5. 수주 완료"),
        };

        return (
          <div
            key={stage}
            className="bg-neutral-100 dark:bg-neutral-800/60 rounded-xl p-3 flex flex-col space-y-3 min-w-[200px]"
          >
            <div className="flex items-center justify-between border-b border-neutral-200 dark:border-neutral-700 pb-2">
              <span className="text-xs font-bold">{stageLabels[stage]}</span>
              <span className="text-[10px] bg-neutral-200 dark:bg-neutral-700 px-1.5 py-0.5 rounded-full font-mono">
                {stageOpps.length}
              </span>
            </div>

            <div className="space-y-2 flex-1 overflow-y-auto max-h-[600px]">
              {stageOpps.length === 0 ? (
                <div className="text-center py-8 text-[11px] text-neutral-400 dark:text-neutral-500">
                  {t("항목 없음")}
                </div>
              ) : (
                stageOpps.map((opp) => (
                  <div
                    key={opp.id}
                    className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-700 rounded-lg p-3 space-y-2 shadow-sm hover:shadow transition"
                  >
                    <div className="text-xs font-bold text-neutral-800 dark:text-neutral-200">
                      {opp.opportunity_name}
                    </div>
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      {opp.customer_name}
                    </div>
                    <div className="flex items-center justify-between text-xs font-mono pt-1 border-t border-neutral-100 dark:border-neutral-800">
                      <span className="text-indigo-600 dark:text-indigo-400 font-bold">
                        {(opp.expected_amount || 0).toLocaleString()}{t('원')}
                      </span>
                      <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-semibold">
                        {opp.win_probability}%
                      </span>
                    </div>

                    {stage !== "WON" && stage !== "LOST" && (
                      <button
                        onClick={() => onAdvanceStage(opp.id, opp.stage)}
                        className="w-full mt-2 text-[10px] bg-indigo-50 dark:bg-indigo-950/50 hover:bg-indigo-100 text-indigo-700 dark:text-indigo-300 py-1 rounded font-semibold transition"
                      >
                        {t("다음 단계 전이 ➔")}
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
