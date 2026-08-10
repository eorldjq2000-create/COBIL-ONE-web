'use client';

import React, { useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, Play, CheckCircle2, ChevronRight, RefreshCw, Box } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { useProductionRouting, RoutingStep } from '@/hooks/useProductionRouting';

import { RoutingBypassModal } from '@/components/production/RoutingBypassModal';
import { ShieldAlert } from 'lucide-react';

export default function ProductionRoutingPage() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const { steps, loading, isSubmitting, advanceStep } = useProductionRouting();
  const [movingStep, setMovingStep] = useState<RoutingStep | null>(null);
  const [bypassStep, setBypassStep] = useState<RoutingStep | null>(null);

  const handleAdvanceStep = async (moveQty: number) => {
    if (!movingStep || !movingStep.id) return;
    await advanceStep(movingStep.id, moveQty);
    setMovingStep(null);
  };

  return (
    <SubscriptionGuard moduleId="production">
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
          <Link href={`/${appUser?.company_code || 'ko'}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-xl font-bold">{t('공정 라우팅 & 진행률 트래킹')}</h1>
            <p className="text-xs text-neutral-400">{t('제조 공정 순서별 완성 수량 및 공정 간 자재 이동 (실시간 DB 연동)')}</p>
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
                const pct = step.totalQty > 0 ? Math.round((step.completedQty / step.totalQty) * 100) : 0;
                return (
                  <div key={step.id || step.stepNumber} className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="w-6 h-6 rounded-full bg-blue-500/10 text-blue-500 font-bold text-xs flex items-center justify-center">{step.stepNumber}</span>
                        <h3 className="font-bold text-sm">{step.stationName}</h3>
                      </div>
                      <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${step.status === 'COMPLETED' ? 'bg-emerald-500/10 text-emerald-500' : step.status === 'IN_PROGRESS' ? 'bg-blue-500/10 text-blue-500 animate-pulse' : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-400'}`}>
                        {step.status === 'COMPLETED' ? t('공정 완료') : step.status === 'IN_PROGRESS' ? t('공정 진행 중') : t('대기 중')}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex justify-between text-xs font-bold">
                        <span className="text-neutral-400">{step.item}</span>
                        <span>{step.completedQty} / {step.totalQty} {t('개')} ({pct}%)</span>
                      </div>
                      <div className="w-full h-2 bg-neutral-100 dark:bg-neutral-800 rounded-full overflow-hidden">
                        <div className="h-full bg-gradient-to-r from-blue-500 to-indigo-600 transition-all duration-500" style={{ width: `${pct}%` }} />
                      </div>
                    </div>

                    {step.status !== 'COMPLETED' && (
                      <div className="pt-1 flex justify-end gap-2">
                        <button onClick={() => setBypassStep(step)} className="px-3 py-1.5 bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-800 font-bold text-xs rounded-xl flex items-center gap-1">
                          <ShieldAlert className="w-3.5 h-3.5" />{t('긴급 공정 우회')}
                        </button>
                        <button onClick={() => setMovingStep(step)} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl flex items-center gap-1">
                          <ChevronRight className="w-3.5 h-3.5" />{t('다음 공정으로 수량 이동')}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {movingStep && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-sm bg-[#121318] text-white rounded-3xl border border-white/10 p-6 space-y-4 text-xs">
              <h3 className="font-bold text-sm">{movingStep.stationName} - {t('수량 이동')}</h3>
              <p className="text-neutral-400">{t('완성 수량을 다음 공정 작업장으로 인계합니다.')}</p>
              <div className="flex gap-2">
                {[10, 50, 100].map(qty => (
                  <button key={qty} disabled={isSubmitting} onClick={() => handleAdvanceStep(qty)} className="flex-1 py-3 bg-neutral-800 hover:bg-blue-600 text-white font-bold rounded-xl disabled:opacity-50">{qty}{t('개 이동')}</button>
                ))}
              </div>
              <button onClick={() => setMovingStep(null)} className="w-full py-2 text-neutral-400 hover:text-white font-bold">{t('취소')}</button>
            </div>
          </div>
        )}
      </div>
    </SubscriptionGuard>
  );
}
