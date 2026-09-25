'use client';

import React from 'react';
import { CreditCard, Send, CheckCircle2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { CardTransactionItem } from "./components/CardsContent";

interface CardTransactionCardProps {
  transaction: CardTransactionItem;
  onClaimExpense: (id: string, item: CardTransactionItem) => void;
}

export function CardTransactionCard({ transaction, onClaimExpense }: CardTransactionCardProps) {
  const { t, formatCurrency } = useLanguage();
  const isCancelled = transaction.cancel_status === 'CANCELLED';
  const isPartial = transaction.cancel_status === 'PARTIAL';
  const isRejected = transaction.cancel_status === 'REJECTED';

  const renderSourceBadge = () => {
    if (transaction.entryType === 'CODEF') {
      return <span className="px-1.5 py-0.5 rounded text-[10px] bg-blue-500/10 text-blue-600 dark:text-blue-400 font-bold border border-blue-500/20">CODEF</span>;
    }
    if (transaction.fileObjectKey || transaction.id.startsWith('CARD_')) {
      return <span className="px-1.5 py-0.5 rounded text-[10px] bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 font-bold border border-emerald-500/20">{t('엑셀')}</span>;
    }
    return <span className="px-1.5 py-0.5 rounded text-[10px] bg-neutral-500/10 text-neutral-600 dark:text-neutral-400 font-bold border border-neutral-500/20">{t('수동')}</span>;
  };

  const renderCancelBadge = () => {
    if (isCancelled) return <span className="px-1.5 py-0.5 rounded text-[10px] bg-rose-500/10 text-rose-500 font-bold border border-rose-500/20">{t('취소')}</span>;
    if (isPartial) return <span className="px-1.5 py-0.5 rounded text-[10px] bg-amber-500/10 text-amber-500 font-bold border border-amber-500/20">{t('부분취소')}</span>;
    if (isRejected) return <span className="px-1.5 py-0.5 rounded text-[10px] bg-neutral-500/10 text-neutral-500 font-bold border border-neutral-500/20">{t('거절')}</span>;
    return null;
  };

  return (
    <div className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-3">
      <div className="flex justify-between items-center">
        <div className="font-bold flex items-center gap-2 flex-wrap">
          {renderSourceBadge()}
          {renderCancelBadge()}
          <CreditCard className="w-4 h-4 text-blue-500 shrink-0" />
          <span>{transaction.merchant_name}</span> ({transaction.card_no})
          {transaction.categoryRecommendation && (
            <span className={`px-2 py-0.5 rounded text-[10px] ${transaction.deductibleStatus === 'DEDUCTIBLE' ? 'bg-emerald-500/10 text-emerald-500 font-bold' : 'bg-rose-500/10 text-rose-500 font-bold'}`}>
              {transaction.categoryRecommendation}
            </span>
          )}
        </div>
        <span className="text-neutral-400 text-xs">{t('승인일시')}: <strong>{transaction.approved_at}</strong></span>
      </div>

      <div className="flex justify-between items-center pt-1 text-xs">
        <div>
          {isCancelled ? (
            <div className="flex items-center gap-1.5">
              <span>{t('결제 금액')}:</span>
              <span className="line-through text-neutral-400 font-mono">{formatCurrency(transaction.amount)}</span>
              <strong className="text-rose-500 font-mono font-bold">{t('취소')} {formatCurrency(transaction.cancel_amount || transaction.amount)}</strong>
            </div>
          ) : isPartial ? (
            <div className="flex items-center gap-1.5">
              <span>{t('결제 금액')}:</span>
              <strong className="text-neutral-900 dark:text-white font-mono">{formatCurrency(transaction.amount)}</strong>
              <span className="text-amber-500 font-mono">({t('부분취소')} {formatCurrency(transaction.cancel_amount || 0)})</span>
            </div>
          ) : (
            <div>{t('결제 금액')}: <strong className="text-sm text-neutral-900 dark:text-white font-mono">{formatCurrency(transaction.amount)}</strong></div>
          )}
        </div>

        {isCancelled ? (
          <span className="text-neutral-400 text-[11px] font-medium">{t('승인 취소됨')}</span>
        ) : transaction.claimStatus === 'APPROVAL_NEEDED' ? (
          <button onClick={() => onClaimExpense(transaction.id, transaction)} className="px-3 py-1.5 bg-blue-600 text-white font-bold rounded-lg flex items-center gap-1 hover:bg-blue-700 transition">
            <Send className="w-3.5 h-3.5" />{t('1-클릭 지출결의서 기안')}
          </button>
        ) : (
          <span className="px-3 py-1 bg-amber-500/10 text-amber-500 font-bold rounded-lg flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" />{t('결재 대기 중')}</span>
        )}
      </div>
    </div>
  );
}
