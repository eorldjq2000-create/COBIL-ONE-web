"use client";

import React from 'react';
import { Coins, ArrowDownRight, Loader2 } from 'lucide-react';
import { useLanguage } from "@/contexts/LanguageContext";
import { useV2List } from "@/hooks/v2/useV2List";

interface AiUsageLedgerItem {
  id?: string;
  interaction_id?: string | null;
  model: string;
  cost_krw?: string | number | null;
  occurred_at: string;
  idempotency_key?: string;
  created_at?: string;
}

interface AiCoinHistorySectionProps {
  appUser?: { company_code?: string | null; uid?: string | null } | null;
}

export default function AiCoinHistorySection({ appUser }: AiCoinHistorySectionProps) {
  const { t } = useLanguage();
  const companyId = appUser?.company_code || undefined;

  const { data, loading, error } = useV2List<AiUsageLedgerItem>(
    'ai-usage-ledgers',
    { limit: 50 },
    { companyId }
  );

  const rows = data || [];

  return (
    <section className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 shadow-sm overflow-hidden transition">
      <div className="w-full p-6 flex flex-col hover:bg-neutral-50 dark:hover:bg-neutral-850 transition">
        <div className="flex items-center gap-3 mb-4">
          <div className="p-2.5 bg-blue-50 dark:bg-blue-950 text-blue-600 rounded-xl">
            <Coins className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-extrabold text-base text-neutral-900 dark:text-white flex items-center gap-2">
              {t('AI 사용 및 코인 내역')}
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              {t('스마트 문서 분석 및 AI 모델 호출에 따른 사용 내역을 확인합니다.')}
            </p>
          </div>
        </div>

        <div className="bg-neutral-50 dark:bg-neutral-950 rounded-xl border border-neutral-200 dark:border-neutral-800 p-4 min-h-[160px]">
          {loading ? (
            <div className="flex items-center justify-center h-32" data-testid="ai-history-loading">
              <Loader2 className="w-6 h-6 animate-spin text-neutral-400" />
            </div>
          ) : error ? (
            <div className="flex flex-col items-center justify-center h-32 text-neutral-500 text-sm">
              <Coins className="w-8 h-8 mb-2 opacity-20" />
              {t('내역을 불러오지 못했습니다')}
            </div>
          ) : rows.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-32 text-neutral-500 text-sm" data-testid="ai-history-empty">
              <Coins className="w-8 h-8 mb-2 opacity-20" />
              {t('아직 코인 사용 내역이 없습니다.')}
            </div>
          ) : (
            <div className="space-y-3" data-testid="ai-history-list">
              {rows.map((item, idx) => {
                const dateVal = item.occurred_at || item.created_at;
                const dateStr = dateVal ? new Date(dateVal).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }) : '';
                const cost = item.cost_krw != null ? Number(item.cost_krw).toLocaleString() : '0';

                return (
                  <div
                    key={item.id || item.idempotency_key || idx}
                    className="flex items-center justify-between p-3 bg-white dark:bg-neutral-900 rounded-lg border border-neutral-100 dark:border-neutral-800 shadow-sm"
                  >
                    <div className="flex items-center gap-3">
                      <div className="p-2 rounded-lg bg-red-50 text-red-600 dark:bg-red-900/20">
                        <ArrowDownRight className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="text-sm font-bold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
                          <span>{item.model}</span>
                          <span className="text-[11px] font-normal text-neutral-400 dark:text-neutral-500">
                            {t('AI 사용')}
                          </span>
                        </div>
                        <div className="text-[10px] text-neutral-500 font-mono">
                          {dateStr}
                        </div>
                      </div>
                    </div>
                    <div className="text-sm font-extrabold text-red-600 font-mono">
                      -{cost} {t('원')}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
