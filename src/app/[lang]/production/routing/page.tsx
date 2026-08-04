'use client';

import React, { useState } from 'react';
import SubscriptionGuard from "@/components/SubscriptionGuard";
import { ArrowLeft, Play, CheckCircle2, ChevronRight, RefreshCw, Box } from "lucide-react";
import Link from "next/link";
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from "@/contexts/LanguageContext";
import { toast } from 'sonner';

interface RoutingStep {
  stepNumber: number;
  stationName: string;
  item: string;
  totalQty: number;
  completedQty: number;
  status: 'PENDING' | 'IN_PROGRESS' | 'COMPLETED';
}

const INITIAL_ROUTING: RoutingStep[] = [
  { stepNumber: 1, stationName: '1공정: 자재 절단', item: '프레임 원자재', totalQty: 1000, completedQty: 1000, status: 'COMPLETED' },
  { stepNumber: 2, stationName: '2공정: 정밀 CNC 가공', item: '하우징 가공품', totalQty: 1000, completedQty: 650, status: 'IN_PROGRESS' },
  { stepNumber: 3, stationName: '3공정: 표면 도금/아노다이징', item: '도금 하우징', totalQty: 1000, completedQty: 0, status: 'PENDING' },
  { stepNumber: 4, stationName: '4공정: 최종 메인보드 조립', item: '산업용 패널 어셈블리', totalQty: 1000, completedQty: 0, status: 'PENDING' },
];

export default function ProductionRoutingPage() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const [steps, setSteps] = useState<RoutingStep[]>(INITIAL_ROUTING);
  const [movingStep, setMovingStep] = useState<RoutingStep | null>(null);

  const handleAdvanceStep = (moveQty: number) => {
    if (!movingStep) return;
    setSteps(prev => prev.map(s => {
      if (s.stepNumber === movingStep.stepNumber) {
        const nextCompleted = Math.min(s.totalQty, s.completedQty + moveQty);
        return {
          ...s,
          completedQty: nextCompleted,
          status: nextCompleted >= s.totalQty ? 'COMPLETED' : 'IN_PROGRESS'
        };
      }
      return s;
    }));
    toast.success(t(`[${movingStep.stationName}] ${moveQty}개 수량이 성공적으로 다음 공정으로 이동되었습니다.`));
    setMovingStep(null);
  };

  return (
    <SubscriptionGuard moduleId="production">
      <div className="min-h-screen bg-[#F8F9FB] dark:bg-[#090A0F] text-neutral-900 dark:text-neutral-100 p-6 space-y-6 font-jakarta">
        <header className="flex items-center gap-3">
          <Link href={`/${appUser?.company_code || 'ko'}/dashboard`} className="p-2 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-100">
            <ArrowLeft className="w-5 h-5" />
          </Link>
          <div>
            <h1 className="text-xl font-bold">{t('공정 라우팅 & 진행률 트래킹')}</h1>
            <p className="text-xs text-neutral-400">{t('제조 공정 순서별 완성 수량 및 공정 간 자재 이동')}</p>
          </div>
        </header>

        <div className="space-y-4">
          {steps.map((step) => {
            const pct = Math.round((step.completedQty / step.totalQty) * 100);
            return (
              <div key={step.stepNumber} className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-3">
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
                  <div className="pt-1 flex justify-end">
                    <button onClick={() => setMovingStep(step)} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs rounded-xl flex items-center gap-1">
                      <ChevronRight className="w-3.5 h-3.5" />{t('다음 공정으로 수량 이동')}
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {movingStep && (
          <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="w-full max-w-sm bg-[#121318] text-white rounded-3xl border border-white/10 p-6 space-y-4 text-xs">
              <h3 className="font-bold text-sm">{movingStep.stationName} - {t('수량 이동')}</h3>
              <p className="text-neutral-400">{t('완성 수량을 다음 공정 작업장으로 인계합니다.')}</p>
              <div className="flex gap-2">
                {[100, 200, 350].map(qty => (
                  <button key={qty} onClick={() => handleAdvanceStep(qty)} className="flex-1 py-3 bg-neutral-800 hover:bg-blue-600 text-white font-bold rounded-xl">{qty}{t('개 이동')}</button>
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
