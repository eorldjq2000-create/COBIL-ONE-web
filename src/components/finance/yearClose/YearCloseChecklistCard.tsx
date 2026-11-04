'use client';

import React from 'react';
import Link from 'next/link';
import { CheckCircle2, XCircle, AlertTriangle, ArrowRight } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { formatAmount } from './formatters';
import type { FiscalYearChecklist } from './types';

interface YearCloseChecklistCardProps {
  checklist: FiscalYearChecklist | null | undefined;
  isLoading: boolean;
  isActing: boolean;
  canStart: boolean;
  onStartClosing: () => void;
  isMasterOrAdmin: boolean;
  isBranchUser: boolean;
}

const rowCls = 'flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between rounded-xl bg-neutral-50/80 p-3.5 dark:bg-neutral-800/40';
const linkCls = 'inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400';

export function YearCloseChecklistCard({
  checklist,
  isLoading,
  isActing,
  canStart,
  onStartClosing,
  isMasterOrAdmin,
  isBranchUser,
}: YearCloseChecklistCardProps) {
  const { t } = useLanguage();

  if (!checklist) {
    return (
      <div className="rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900">
        <p className="text-sm text-neutral-500 dark:text-neutral-400">{t('점검표를 불러오는 중입니다...')}</p>
      </div>
    );
  }

  const unapprovedCount = checklist.unapproved_entries_count || 0;
  const unlockedCount = (checklist.unlocked_months || []).length;
  const isBalanced = checklist.is_trial_balance_balanced;
  const warnings = checklist.suspense_warnings || [];
  const blockers = checklist.blockers || [];
  const disableAction = !canStart || !isMasterOrAdmin || isBranchUser || isActing || isLoading;

  return (
    <div className="rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
      <div className="mb-5 flex items-center justify-between border-b border-neutral-100 pb-4 dark:border-neutral-800">
        <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">{t('결산 전 점검')}</h2>
        <span className="text-xs text-neutral-500 dark:text-neutral-400">
          {canStart ? t('결산 진행 가능') : t('점검 미완료 항목 존재')}
        </span>
      </div>

      <div className="space-y-3">
        {/* 1. 미승인 전표 */}
        <div className={rowCls}>
          <div className="flex items-center gap-3">
            {unapprovedCount === 0 ? <CheckCircle2 className="h-5 w-5 text-emerald-600" /> : <XCircle className="h-5 w-5 text-red-600" />}
            <span className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
              {unapprovedCount === 0 ? t('미승인 전표 0건') : `${t('미승인 전표')} ${unapprovedCount}${t('건')}`}
            </span>
          </div>
          {unapprovedCount > 0 && <Link href="/finance/journal-entries" className={linkCls}>{t('전표 목록 보기 →')}</Link>}
        </div>

        {/* 2. 미마감 월 */}
        <div className={rowCls}>
          <div className="flex items-center gap-3">
            {unlockedCount === 0 ? <CheckCircle2 className="h-5 w-5 text-emerald-600" /> : <XCircle className="h-5 w-5 text-red-600" />}
            <span className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
              {unlockedCount === 0 ? t('12개월 전체 마감 완료') : `${t('마감 안 된 달')} ${unlockedCount}${t('개')} (${checklist.unlocked_months.join(', ')})`}
            </span>
          </div>
          {unlockedCount > 0 && <Link href="/finance/journal-entries" className={linkCls}>{t('월 마감 화면 →')}</Link>}
        </div>

        {/* 3. 차대 일치 */}
        <div className={rowCls}>
          <div className="flex items-center gap-3">
            {isBalanced ? <CheckCircle2 className="h-5 w-5 text-emerald-600" /> : <XCircle className="h-5 w-5 text-red-600" />}
            <span className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
              {isBalanced ? t('차변·대변 일치') : `${t('차대 불일치')} (${t('차액')}: ${formatAmount(checklist.trial_balance_diff)} ${t('원')})`}
            </span>
          </div>
          {!isBalanced && <Link href="/finance/general-ledger" className={linkCls}>{t('원장 보기 →')}</Link>}
        </div>

        {/* 4. 가지급금·가수금 */}
        <div className="rounded-xl bg-neutral-50/80 p-3.5 dark:bg-neutral-800/40">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              {warnings.length === 0 ? <CheckCircle2 className="h-5 w-5 text-emerald-600" /> : <AlertTriangle className="h-5 w-5 text-amber-600" />}
              <span className="text-sm font-medium text-neutral-800 dark:text-neutral-200">
                {warnings.length === 0 ? t('가지급금·가수금 잔액 없음') : t('가지급금·가수금 잔액 경고')}
              </span>
            </div>
            {warnings.length > 0 && <Link href="/finance/general-ledger" className={linkCls}>{t('원장 보기 →')}</Link>}
          </div>
          {warnings.length > 0 && (
            <ul className="mt-2 space-y-1 pl-8 text-xs text-neutral-600 dark:text-neutral-400">
              {warnings.map((w) => (
                <li key={w.account_code}>• {w.account_name} ({w.account_code}): {formatAmount(w.balance)} {t('원')}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {blockers.length > 0 && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50/70 p-4 text-xs text-red-800 dark:border-red-900/60 dark:bg-red-950/30 dark:text-red-300">
          <p className="font-semibold">{t('결산 시작 불가 사유')}:</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {blockers.map((b, idx) => <li key={idx}>{b}</li>)}
          </ul>
        </div>
      )}

      <div className="mt-6 flex flex-col items-end gap-2 border-t border-neutral-100 pt-4 dark:border-neutral-800">
        <button
          type="button"
          onClick={onStartClosing}
          disabled={disableAction}
          className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-neutral-300 dark:disabled:bg-neutral-800"
        >
          {isActing ? t('결산 시작 중...') : t('결산 시작')}
          <ArrowRight className="h-4 w-4" />
        </button>
        {!isMasterOrAdmin && <p className="text-xs text-neutral-500 dark:text-neutral-400">{t('대표·관리자만 결산할 수 있습니다.')}</p>}
      </div>
    </div>
  );
}
