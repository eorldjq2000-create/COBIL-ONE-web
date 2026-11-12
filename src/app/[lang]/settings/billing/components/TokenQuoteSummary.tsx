'use client';

import React, { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { V2Error } from '@/lib/v2/client';
import { fetchTokenQuote, type TokenQuoteView } from './v2TokenPurchase';

export interface TokenQuoteSummaryProps {
  quantity: number;
  balance: number;
  onQuantityChange: (n: number) => void;
  onCharge: () => void;
  isCharging: boolean;
  formatCurrency: (v: number) => string;
  t: (k: string) => string;
}

function useTokenQuote(quantity: number, t: (k: string) => string) {
  const [state, setState] = useState<{ quote: TokenQuoteView | null; error: string | null }>({
    quote: null,
    error: null,
  });

  useEffect(() => {
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const res = await fetchTokenQuote(quantity);
        if (alive) setState({ quote: res, error: null });
      } catch (e) {
        if (alive) {
          const message = e instanceof V2Error && e.message ? e.message : t('견적을 불러오지 못했습니다.');
          setState({ quote: null, error: message });
        }
      }
    }, 300);

    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [quantity, t]);

  return state;
}

export function TokenQuoteSummary({
  quantity,
  balance,
  onQuantityChange,
  onCharge,
  isCharging,
  formatCurrency,
  t,
}: TokenQuoteSummaryProps) {
  const { quote, error } = useTokenQuote(quantity, t);

  return (
    <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-purple-100 dark:border-purple-900/40 space-y-4">
      <div className="text-sm font-semibold text-purple-700 dark:text-purple-300">
        {t('현재 잔액 {n}개').replace('{n}', new Intl.NumberFormat('ko-KR').format(balance))}
      </div>

      {quote && (
        <>
          <div className="flex justify-between items-center text-sm text-slate-500">
            <span>{t('공급가액')}</span>
            <span>{formatCurrency(Number(quote.supplyKrw))}</span>
          </div>

          <div className="flex justify-between items-center text-sm text-slate-500">
            <span>{t('부가세')}</span>
            <span>{formatCurrency(Number(quote.vatKrw))}</span>
          </div>

          {quote.discountRate > 0 && (
            <div className="flex justify-end items-center">
              <span className="bg-red-100 text-red-600 dark:bg-red-900/30 dark:text-red-400 px-2 py-0.5 rounded-full text-xs font-bold">
                {quote.discountRate}% {t('적용')}
              </span>
            </div>
          )}

          {quote.cheaperQuantity != null && (
            <div className="p-3 bg-purple-50 dark:bg-purple-950/40 rounded-xl flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-sm">
              <span className="text-purple-900 dark:text-purple-200">
                {t('{n}개를 사면 할인이 커져 오히려 더 싸요.').replace(
                  '{n}',
                  new Intl.NumberFormat('ko-KR').format(quote.cheaperQuantity)
                )}
              </span>
              <button
                type="button"
                onClick={() => onQuantityChange(quote.cheaperQuantity!)}
                className="px-3 py-1 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-bold shrink-0 min-h-11 w-full sm:w-auto"
              >
                {t('{n}개로 바꾸기').replace(
                  '{n}',
                  new Intl.NumberFormat('ko-KR').format(quote.cheaperQuantity)
                )}
              </button>
            </div>
          )}
        </>
      )}

      {error && (
        <div role="alert" className="text-sm font-medium text-red-600 dark:text-red-400">
          {error}
        </div>
      )}

      {!quote && !error && (
        <div className="text-sm text-slate-400">
          {t('견적을 불러오는 중이에요.')}
        </div>
      )}

      <div className="border-t border-dashed border-purple-200 dark:border-purple-800 pt-4 flex flex-col gap-3 sm:flex-row sm:justify-between sm:items-end">
        <div>
          <span className="text-xs text-slate-400 block">{t('최종 결제 금액')}</span>
          <span className="text-3xl font-black text-purple-600 dark:text-purple-400">
            {quote ? formatCurrency(Number(quote.totalKrw)) : '-'}
          </span>
        </div>

        <button
          type="button"
          onClick={onCharge}
          disabled={isCharging || !quote}
          className="px-8 py-3.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-base shadow-lg shadow-purple-500/25 transition-all disabled:opacity-50 flex items-center gap-2 w-full sm:w-auto justify-center"
        >
          <Sparkles className="w-5 h-5" />
          {isCharging ? t('결제 진행 중...') : t('즉시 충전하기')}
        </button>
      </div>
    </div>
  );
}
