'use client';

import React from 'react';
import { Check, X } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useConfirm } from '@/components/common/confirm/useConfirm';
import { formatAmount } from './formatters';
import type { YearClosePreview } from './types';

interface YearClosePreviewCardProps {
  preview: YearClosePreview | null | undefined;
  year: number;
  isLoading: boolean;
  isActing: boolean;
  onCancel: () => void;
  onExecuteClose: () => void;
  isMasterOrAdmin: boolean;
  isBranchUser: boolean;
}

export function YearClosePreviewCard({
  preview,
  year,
  isLoading,
  isActing,
  onCancel,
  onExecuteClose,
  isMasterOrAdmin,
  isBranchUser,
}: YearClosePreviewCardProps) {
  const { t } = useLanguage();
  const confirm = useConfirm();

  if (!preview) {
    return (
      <div className="rounded-2xl border border-neutral-200 bg-white p-6 dark:border-neutral-800 dark:bg-neutral-900">
        <p className="text-sm text-neutral-500">{t('결산 미리보기 데이터를 불러오는 중입니다...')}</p>
      </div>
    );
  }

  const { netIncome, revenues, expenses, carryforwardBalances } = preview;
  const isProfit = netIncome >= 0;
  const disableAction = !isMasterOrAdmin || isBranchUser || isActing || isLoading;

  const handleConfirmCloseClick = async () => {
    const ok = await confirm({
      title: t('결산 확정'),
      message: `${year} ${t('회계연도 결산을 확정하시겠습니까?')}\n${t('손익 대체 전표와 차기 이월 전표가 생성되고 12개월 장부가 마감됩니다.')}\n${t('(마감 후 대표자만 사유 입력 후 재오픈 가능)')}`,
      confirmText: t('결산 확정'),
      cancelText: t('취소'),
      danger: true,
    });
    if (ok) {
      onExecuteClose();
    }
  };

  return (
    <div className="rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-xs dark:border-neutral-800 dark:bg-neutral-900">
      <div className="mb-5 flex items-center justify-between border-b border-neutral-100 pb-4 dark:border-neutral-800">
        <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">{t('손익 대체 및 기수 이월 미리보기')}</h2>
        <span className="text-xs text-neutral-500">{year}{t('년도 결산 진행 중')}</span>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* 좌측: 손익 대체 미리보기 */}
        <div className="flex flex-col rounded-xl border border-neutral-200/80 bg-neutral-50/50 p-4 dark:border-neutral-800 dark:bg-neutral-800/30">
          <h3 className="mb-3 text-sm font-semibold text-neutral-800 dark:text-neutral-200">{t('손익 대체 미리보기')}</h3>
          <div className="max-h-60 flex-1 space-y-2 overflow-y-auto pr-1 text-xs">
            {revenues.length === 0 && expenses.length === 0 && (
              <p className="py-4 text-center text-neutral-400">{t('손익 계정 잔액이 없습니다.')}</p>
            )}
            {revenues.map((rev) => (
              <div key={rev.code} className="flex items-center justify-between border-b border-neutral-200/50 py-1 dark:border-neutral-700/50">
                <span className="text-neutral-700 dark:text-neutral-300">{rev.name} ({rev.code})</span>
                <span className="font-mono font-medium text-emerald-600 dark:text-emerald-400">{formatAmount(rev.amount)} {t('원')}</span>
              </div>
            ))}
            {expenses.map((exp) => (
              <div key={exp.code} className="flex items-center justify-between border-b border-neutral-200/50 py-1 dark:border-neutral-700/50">
                <span className="text-neutral-700 dark:text-neutral-300">{exp.name} ({exp.code})</span>
                <span className="font-mono font-medium text-rose-600 dark:text-rose-400">-{formatAmount(exp.amount)} {t('원')}</span>
              </div>
            ))}
          </div>

          <div className="mt-4 flex items-center justify-between rounded-lg bg-white p-3 font-semibold shadow-2xs dark:bg-neutral-800">
            <span className="text-xs text-neutral-800 dark:text-neutral-200">{isProfit ? t('당기순이익') : t('당기순손실')}</span>
            <span className={`font-mono text-sm ${isProfit ? 'text-emerald-600' : 'text-rose-600'}`}>
              {formatAmount(Math.abs(netIncome))} {t('원')}
            </span>
          </div>
        </div>

        {/* 우측: 차기 이월 잔액 */}
        <div className="flex flex-col rounded-xl border border-neutral-200/80 bg-neutral-50/50 p-4 dark:border-neutral-800 dark:bg-neutral-800/30">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-neutral-800 dark:text-neutral-200">{t('이월 잔액')} ({year + 1}-01-01)</h3>
            <span className="text-2xs rounded bg-blue-100 px-1.5 py-0.5 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">{t('이월이익잉여금 375 반영')}</span>
          </div>
          <div className="max-h-60 flex-1 space-y-2 overflow-y-auto pr-1 text-xs">
            {carryforwardBalances.length === 0 ? (
              <p className="py-4 text-center text-neutral-400">{t('이월 대상 잔액이 없습니다.')}</p>
            ) : (
              carryforwardBalances.map((item) => (
                <div key={item.code} className="flex items-center justify-between border-b border-neutral-200/50 py-1 dark:border-neutral-700/50">
                  <span className="text-neutral-700 dark:text-neutral-300">{item.name} ({item.code})</span>
                  <span className="font-mono font-medium text-neutral-800 dark:text-neutral-200">
                    {formatAmount(item.amount)} {t('원')} <span className="text-neutral-400">({item.side === 'debit' ? t('차변') : t('대변')})</span>
                  </span>
                </div>
              ))
            )}
          </div>
          <div className="mt-4 rounded-lg bg-blue-50/70 p-2.5 text-2xs text-blue-800 dark:bg-blue-950/40 dark:text-blue-300">
            {t('확정 시 자산·부채·자본 잔액이 다음 연도 1월 1일 기초잔액으로 자동 이월됩니다.')}
          </div>
        </div>
      </div>

      <div className="mt-6 flex items-center justify-end gap-3 border-t border-neutral-100 pt-4 dark:border-neutral-800">
        <button
          type="button"
          onClick={onCancel}
          disabled={isActing}
          className="inline-flex items-center gap-1.5 rounded-xl border border-neutral-300 bg-white px-4 py-2 text-sm font-medium text-neutral-700 hover:bg-neutral-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-neutral-300"
        >
          <X className="h-4 w-4" />
          {t('취소')}
        </button>
        <button
          type="button"
          onClick={handleConfirmCloseClick}
          disabled={disableAction}
          className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-neutral-300 dark:disabled:bg-neutral-800"
        >
          <Check className="h-4 w-4" />
          {isActing ? t('결산 확정 중...') : t('결산 확정')}
        </button>
      </div>
    </div>
  );
}
