'use client';

import React, { useState, useEffect } from 'react';
import { useOnboarding } from '@/hooks/useOnboarding';
import { useLanguage } from '@/contexts/LanguageContext';
import { getRouteLocale } from '@/utils/locale';
import { useGuideTour } from '@/contexts/GuideTourContext';
import { OnboardingStepRow } from './OnboardingStepRow';
import { Sparkles, X, ChevronDown, ChevronUp } from 'lucide-react';

export function OnboardingCard() {
  const { data, loading, skipStep, unskipStep, doneStep, dismiss, refetch } = useOnboarding();
  const { lang, t } = useLanguage();
  const routeLocale = getRouteLocale(lang);
  const { startTour } = useGuideTour();
  const [isExpanded, setIsExpanded] = useState(true);
  const [showSkeleton, setShowSkeleton] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setShowSkeleton(false), 1500);
    return () => clearTimeout(timer);
  }, []);

  if (loading && showSkeleton) {
    return (
      <div className="h-16 w-full rounded-xl bg-zinc-100 dark:bg-zinc-800/60 animate-pulse border border-zinc-200 dark:border-zinc-700" />
    );
  }

  if (!data?.visible || !data.steps || data.steps.length === 0) {
    return null;
  }

  const total = data.steps.length;
  const doneCount = data.steps.filter((s) => s.state === 'done').length;
  const skippedCount = data.steps.filter((s) => s.state === 'skipped').length;
  const processedCount = doneCount + skippedCount;
  const remaining = data.remaining ?? total - processedCount;
  const progressPercent = total > 0 ? Math.round((doneCount / total) * 100) : 0;

  const handleStartTour = () => {
    startTour([
      {
        title: t('✨ 1분 대시보드 온보딩 가이드'),
        description: t('COBIL-ONE 맞춤형 대시보드에 오신 것을 환영합니다!\n기업의 회계, 영업, 생산, 인사 데이터를 한눈에 관리하세요.'),
        moduleKey: 'dashboard',
      },
      {
        title: t('⚙️ 위젯 구성 편집 (자유 배치)'),
        description: t('상단의 [위젯 구성 편집] 버튼을 눌러 꼭 필요한 지표만 자유롭게 켜고 끌 수 있습니다.'),
        moduleKey: 'dashboard',
      },
      {
        title: t('📊 실시간 핵심 지표 카드 & 원터치 이동'),
        description: t('누적 매출, 수주 현황 지표를 확인하고 카드를 클릭하면 해당 세부 관리 화면으로 이동합니다.'),
        moduleKey: 'dashboard',
      },
      {
        title: t('📦 스마트 창고 & 실시간 재고 그리드'),
        description: t('하단 재고 뷰에서 바코드 스캔, LOT 재고실사, 안전재고 부족 알람을 확인하세요.'),
        moduleKey: 'warehouse',
      },
    ]);
  };

  const stepsToRender = isExpanded
    ? data.steps
    : data.steps.filter((s) => s.state === 'todo' || s.state === 'unknown').slice(0, 1);

  return (
    <section
      aria-labelledby="onboarding-card-title"
      className="bg-white dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700/80 rounded-xl p-4 md:p-5 shadow-sm"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-zinc-100 dark:border-zinc-700/60">
        <div>
          <h2 id="onboarding-card-title" className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
            {t('첫 설정 · 남은 단계')} {remaining}
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            {t('필요한 것만 하나씩, 언제든 건너뛸 수 있어요')}
          </p>
        </div>

        <div className="flex items-center gap-2 self-end sm:self-center">
          <button
            type="button"
            onClick={handleStartTour}
            className={[
              'inline-flex items-center gap-1.5 px-3 py-1.5 min-h-[44px]',
              'text-xs font-medium rounded-lg transition',
              'text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-950/40',
              'hover:bg-indigo-100 dark:hover:bg-indigo-950/60',
            ].join(' ')}
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            {t('1분 투어')}
          </button>
          <button
            type="button"
            onClick={() => setIsExpanded((prev) => !prev)}
            className="p-2 min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-zinc-400 hover:text-zinc-600 transition"
            aria-label={isExpanded ? t('접기') : t('펼치기')}
          >
            {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={dismiss}
            className="p-2 min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-zinc-400 hover:text-zinc-600 transition"
            aria-label={t('닫기')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      <div className="mt-3.5 flex flex-col gap-1.5">
        <div className="flex items-center justify-between text-xs text-zinc-500 dark:text-zinc-400">
          <span>
            {t('처리')} {processedCount}/{total} ({t('완료')} {doneCount}·{t('건너뜀')} {skippedCount})
          </span>
          <span>{progressPercent}%</span>
        </div>
        <div
          role="progressbar"
          aria-valuenow={doneCount}
          aria-valuemin={0}
          aria-valuemax={total}
          className="w-full h-2 rounded-full bg-zinc-100 dark:bg-zinc-700/80 overflow-hidden"
        >
          <div
            className="h-full bg-emerald-500 rounded-full transition-all duration-300"
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      <ol className="mt-3 divide-y divide-zinc-100 dark:divide-zinc-800/80">
        {stepsToRender.map((step) => (
          <OnboardingStepRow
            key={step.id}
            step={step}
            lang={routeLocale}
            onSkip={skipStep}
            onUnskip={unskipStep}
            onDone={doneStep}
            onRefetch={refetch}
          />
        ))}
      </ol>
    </section>
  );
}
