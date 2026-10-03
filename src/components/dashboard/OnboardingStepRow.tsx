'use client';

import React from 'react';
import Link from 'next/link';
import { useLanguage } from '@/contexts/LanguageContext';
import { Check, Circle, Minus, AlertCircle } from 'lucide-react';
import type { ComputedStep, StepId } from '@/lib/onboarding/steps';

const LI_CLASS = [
  'flex flex-col sm:flex-row sm:items-center justify-between gap-3 py-3',
  'border-b border-zinc-100 dark:border-zinc-800/80 last:border-b-0 min-w-0',
].join(' ');

const BTN_UNSKIP = [
  'px-3 py-1.5 min-h-[44px] text-xs font-medium rounded-lg transition',
  'text-zinc-600 dark:text-zinc-300 hover:text-zinc-900 dark:hover:text-white',
  'border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800',
].join(' ');

const BTN_RETRY = [
  'px-3 py-1.5 min-h-[44px] text-xs font-medium rounded-lg transition',
  'text-amber-600 dark:text-amber-400 border border-amber-200 dark:border-amber-800',
  'hover:bg-amber-50 dark:hover:bg-amber-950/30',
].join(' ');

const BTN_PRIMARY = [
  'px-3 py-1.5 min-h-[44px] inline-flex items-center text-xs font-medium',
  'text-white bg-indigo-600 hover:bg-indigo-700 rounded-lg transition',
].join(' ');

const BTN_DONE = [
  'px-3 py-1.5 min-h-[44px] text-xs font-medium rounded-lg transition',
  'text-zinc-700 dark:text-zinc-200 bg-zinc-100 dark:bg-zinc-700',
  'hover:bg-zinc-200 dark:hover:bg-zinc-600',
].join(' ');

interface OnboardingStepRowProps {
  step: ComputedStep;
  lang: string;
  onSkip: (id: StepId) => void;
  onUnskip: (id: StepId) => void;
  onDone: (id: StepId) => void;
  onRefetch: () => void;
}

export function OnboardingStepRow({
  step, lang, onSkip, onUnskip, onDone, onRefetch,
}: OnboardingStepRowProps) {
  const { t } = useLanguage();

  const getStepTitle = (id: StepId) => {
    switch (id) {
      case 'profile': return t('회사 문서 정보');
      case 'warehouse': return t('창고 만들기');
      case 'items': return t('품목 엑셀 이관');
      case 'clients': return t('거래처 등록');
      case 'orders': return t('수주 등록');
      case 'bom': return t('BOM 등록');
      case 'opening': return t('기초잔액');
      case 'staff': return t('직원 초대');
      case 'approval': return t('결재선');
    }
  };

  const getStepDesc = (id: StepId) => {
    switch (id) {
      case 'profile': return t('사업자등록번호·직인 등 기본 정보를 입력해요');
      case 'warehouse': return t('첫 창고를 등록해요');
      case 'items': return t('기존 품목을 엑셀로 한 번에 옮겨요');
      case 'clients': return t('거래처를 하나씩 등록해요');
      case 'orders': return t('첫 주문서를 등록해요');
      case 'bom': return t('생산용 자재명세서를 등록해요');
      case 'opening': return t('회계 시작 잔액을 입력해요');
      case 'staff': return t('엑셀로 초대 링크를 보내요');
      case 'approval': return t('양식별 기본 결재선을 정해요');
    }
  };

  const getModuleBadge = (mod: string | null) => {
    if (!mod || mod === 'core') return null;
    let label = mod;
    if (mod === 'sales') label = t('영업');
    else if (mod === 'production') label = t('생산');
    else if (mod === 'finance') label = t('회계');
    else if (mod === 'hr') label = t('인사');
    else if (mod === 'approval') label = t('결재');

    return (
      <span className="ml-1.5 px-1.5 py-0.5 text-[11px] font-medium rounded bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
        ({label})
      </span>
    );
  };

  const renderIcon = () => {
    if (step.state === 'done') {
      return (
        <>
          <Check className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
          <span className="sr-only">{t('완료')}</span>
        </>
      );
    }
    if (step.state === 'skipped') {
      return (
        <>
          <Minus className="w-4 h-4 text-zinc-400 shrink-0" aria-hidden="true" />
          <span className="sr-only">{t('건너뜀')}</span>
        </>
      );
    }
    if (step.state === 'unknown') {
      return (
        <>
          <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" aria-hidden="true" />
          <span className="sr-only">{t('확인 필요')}</span>
        </>
      );
    }
    return (
      <>
        <Circle className="w-4 h-4 text-zinc-400 shrink-0" aria-hidden="true" />
        <span className="sr-only">{t('할 일')}</span>
      </>
    );
  };

  const isBlocked = Boolean(step.blocked_by);
  const descriptionText = isBlocked ? t('먼저 창고를 만들어 주세요') : getStepDesc(step.id);

  return (
    <li className={LI_CLASS}>
      <div className="flex items-start gap-2.5 min-w-0">
        <div className="pt-0.5 shrink-0">{renderIcon()}</div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center flex-wrap gap-1">
            <span className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
              {getStepTitle(step.id)}
            </span>
            {getModuleBadge(step.module)}
          </div>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 break-words">
            {isBlocked && <span className="mr-1 text-indigo-500">ⓘ</span>}
            {descriptionText}
          </p>
        </div>
      </div>

      <div className="flex items-center flex-wrap gap-2 self-end sm:self-center shrink-0">
        {step.state === 'done' && (
          <span className="text-xs text-zinc-400 dark:text-zinc-500 px-2 py-1">
            {step.source === 'detected' ? t('자동 확인됨') : t('완료 표시함')}
          </span>
        )}

        {step.state === 'skipped' && (
          <button type="button" onClick={() => onUnskip(step.id)} className={BTN_UNSKIP}>
            {t('다시 하기')}
          </button>
        )}

        {step.state === 'unknown' && (
          <button type="button" onClick={onRefetch} className={BTN_RETRY}>
            {t('다시 시도')}
          </button>
        )}

        {step.state === 'todo' && (
          <>
            <Link href={isBlocked ? `/${lang}/warehouse` : step.href} className={BTN_PRIMARY}>
              {isBlocked ? t('창고 만들기') : t('열기')}
            </Link>

            {step.id === 'approval' && (
              <button type="button" onClick={() => onDone('approval')} className={BTN_DONE}>
                {t('완료 표시')}
              </button>
            )}

            <button
              type="button"
              onClick={() => onSkip(step.id)}
              className="px-2.5 py-1.5 min-h-[44px] text-xs text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200 transition"
            >
              {t('건너뛰기')}
            </button>
          </>
        )}
      </div>
    </li>
  );
}
