'use client';

import React, { useState } from 'react';
import { ArrowLeft, ChevronRight } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { hasPermission } from '@/utils/permissions/clientPermissions';
import { useProductionRouting, RoutingStep } from '@/hooks/useProductionRouting';
import { RoutingBypassModal } from '@/components/production/RoutingBypassModal';
import { ShieldAlert } from 'lucide-react';
import { RoutingWorkResultModal } from './RoutingWorkResultModal';

export default function RoutingContent() {
  const params = useParams();
  const lang = (params?.lang as string) || 'ko';
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const canWriteProduction = hasPermission(appUser, 'canWriteProduction');
  const { steps, loading, isSubmitting, advanceStep, recordWorkResult } = useProductionRouting();
  const [bypassStep, setBypassStep] = useState<RoutingStep | null>(null);
  const [workModalStep, setWorkModalStep] = useState<RoutingStep | null>(null);

  return (
    <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
      {bypassStep && bypassStep.id && (
        <RoutingBypassModal
          isOpen={!!bypassStep}
          onClose={() => setBypassStep(null)}
          workOrderId={bypassStep.id}
          stationName={bypassStep.stationName}
        />
      )}

      <header className="flex items-center gap-3">
        <Link href={`/${lang}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div>
          <h1 className="text-xl font-bold">{t('공정 라우팅 & 실시간 수율(Yield) 트래킹')}</h1>
          <p className="text-xs text-neutral-400">{t('제조 공정별 완성 수량, 불량(재작업 vs 폐기) 집계 및 실시간 공정 수율 모니터링')}</p>
        </div>
      </header>

      {loading ? (
        <div className="p-8 text-center text-slate-400 font-bold">{t('공정 데이터를 불러오는 중...')}</div>
      ) : (
        <div className="space-y-4">
          {steps.length === 0 ? (
            <div className="p-8 text-center bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 text-neutral-400">
              {t('등록된 생산 공정 라우팅 정보가 없습니다.')}
            </div>
          ) : (
            steps.map((step) => {
              const totalFinished = (step.completedQty || 0) + (step.scrapQty || 0);
              const pct = step.totalQty > 0 ? Math.round((totalFinished / step.totalQty) * 100) : 0;
              const yieldRate = step.yieldRate !== undefined ? step.yieldRate : (totalFinished > 0 ? Math.round(((step.completedQty || 0) / totalFinished) * 100) : 100);

              return (
                <div key={step.id || step.stepNumber} className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-3 shadow-sm">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <span className="w-6 h-6 rounded-full bg-blue-500/10 text-blue-500 font-bold text-xs flex items-center justify-center">{step.stepNumber}</span>
                      <h3 className="font-bold text-sm">{step.stationName}</h3>
                      <span className={`px-2 py-0.5 rounded text-[11px] font-bold font-mono ${yieldRate >= 95 ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300' : 'bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300'}`}>
                        수율 {yieldRate}%
                      </span>
                    </div>
                    <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${step.status === 'COMPLETED' ? 'bg-emerald-500/10 text-emerald-500' : step.status === 'IN_PROGRESS' ? 'bg-blue-500/10 text-blue-500 animate-pulse' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-400'}`}>
                      {step.status === 'COMPLETED' ? t('공정 완료') : step.status === 'IN_PROGRESS' ? t('공정 진행 중') : t('대기 중')}
                    </span>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs font-bold">
                      <span className="text-neutral-400">{step.item}</span>
                      <span>
                        양품 <strong className="text-blue-600 font-mono">{step.completedQty}</strong> / 목표 <strong className="font-mono">{step.totalQty}</strong>개
                        {step.scrapQty ? <span className="text-red-500 font-mono ml-1.5">(폐기 {step.scrapQty}개)</span> : null}
                        {step.reworkQty ? <span className="text-amber-500 font-mono ml-1.5">(재작업 {step.reworkQty}개)</span> : null}
                        <span className="text-neutral-400 ml-1">({pct}%)</span>
                      </span>
                    </div>
                    <div className="w-full h-2.5 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden flex">
                      <div className="h-full bg-blue-600 transition-all duration-500" style={{ width: `${(step.completedQty / step.totalQty) * 100}%` }} />
                      {step.scrapQty ? (
                        <div className="h-full bg-rose-500 transition-all duration-500" style={{ width: `${(step.scrapQty / step.totalQty) * 100}%` }} />
                      ) : null}
                    </div>
                  </div>

                  {step.status !== 'COMPLETED' && canWriteProduction && (
                    <div className="pt-1 flex justify-end gap-2">
                      <button onClick={() => setBypassStep(step)} className="px-3 py-1.5 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800 font-bold text-xs rounded-xl flex items-center gap-1">
                        <ShieldAlert className="w-3.5 h-3.5" />{t('긴급 공정 우회')}
                      </button>
                      <button                        onClick={() => setWorkModalStep(step)}
                        className="px-3.5 py-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl flex items-center gap-1 shadow-sm"
                      >
                        <ChevronRight className="w-3.5 h-3.5" />{t('작업 실적 및 불량 등록')}
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* 작업 실적 등록 모달 (양품, 재작업, 폐기 분기) */}
      {workModalStep && (
        <RoutingWorkResultModal
          workModalStep={workModalStep}
          defaultWorkerName={(appUser as any)?.name || (appUser as any)?.display_name || '작업자'}
          canWriteProduction={canWriteProduction}
          isSubmitting={isSubmitting}
          onSubmit={recordWorkResult}
          onClose={() => setWorkModalStep(null)}
        />
      )}
    </div>
  );
}
