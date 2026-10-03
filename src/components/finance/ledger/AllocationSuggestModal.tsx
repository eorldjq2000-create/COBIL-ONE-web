"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { X, CheckCircle2, ArrowRight } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import type { SuggestionResult } from '@/services/finance/ledgerSuggest';

interface AllocationSuggestModalProps {
  isOpen: boolean;
  onClose: () => void;
  suggestion: SuggestionResult | null;
  onConfirm: () => Promise<void>;
  loading: boolean;
}

export function AllocationSuggestModal({
  isOpen,
  onClose,
  suggestion,
  onConfirm,
  loading,
}: AllocationSuggestModalProps) {
  const { t, formatCurrency } = useLanguage();

  if (!isOpen || !suggestion) return null;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm">
        <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl w-full max-w-lg p-6 shadow-xl space-y-4">
          <div className="flex items-center justify-between border-b border-neutral-100 dark:border-neutral-800 pb-3">
            <h3 className="font-extrabold text-base text-neutral-900 dark:text-white">
              {t('FIFO 반제 제안 확인')}
            </h3>
            <button
              type="button"
              onClick={onClose}
              className="p-1 text-neutral-400 hover:text-neutral-700 dark:hover:text-neutral-200 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="text-xs text-neutral-600 dark:text-neutral-300">
            {t('자동 매칭 알고리즘으로 도출된 반제 쌍입니다. 확인 후 적용 시 원장의 미반제 잔액이 원자적으로 갱신됩니다.')}
          </div>

          {suggestion.pairs.length === 0 ? (
            <div className="p-6 text-center text-xs font-bold text-neutral-500 bg-neutral-50 dark:bg-neutral-800 rounded-xl">
              {t('반제 가능한 미결 쌍이 없습니다.')}
            </div>
          ) : (
            <div className="max-h-60 overflow-y-auto space-y-2">
              {suggestion.pairs.map((p, idx) => (
                <div
                  key={idx}
                  className="flex items-center justify-between p-3 rounded-xl bg-neutral-50 dark:bg-neutral-800/80 text-xs font-mono"
                >
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-blue-600 truncate max-w-[100px]">{p.debit_ref}</span>
                    <ArrowRight className="w-3.5 h-3.5 text-neutral-400" />
                    <span className="font-bold text-emerald-600 truncate max-w-[100px]">{p.credit_ref}</span>
                  </div>
                  <div className="text-right">
                    <div className="font-black text-neutral-900 dark:text-white">
                      {formatCurrency(p.amount)}
                    </div>
                    <div className="text-[10px] text-neutral-400 font-sans">{p.rule}</div>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="p-3 bg-neutral-100 dark:bg-neutral-800 rounded-xl text-xs space-y-1">
            <div className="flex justify-between">
              <span className="text-neutral-500">{t('총 반제 제안 금액')}:</span>
              <span className="font-extrabold font-mono text-neutral-900 dark:text-white">
                {formatCurrency(suggestion.totalSuggestedAmount)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-neutral-500">{t('잔여 미반제 크레딧')}:</span>
              <span className="font-bold font-mono text-emerald-600">
                {formatCurrency(suggestion.unappliedCredit)}
              </span>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-bold text-neutral-600 hover:bg-neutral-100 rounded-xl"
            >
              {t('취소')}
            </button>
            <button
              type="button"
              onClick={onConfirm}
              disabled={loading || suggestion.pairs.length === 0}
              className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold
                text-white bg-blue-600 hover:bg-blue-700 rounded-xl transition disabled:opacity-50`}
            >
              <CheckCircle2 className="w-4 h-4" />
              {loading ? t('적용 중...') : t('제안 확정 적용')}
            </button>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
