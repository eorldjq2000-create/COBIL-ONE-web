'use client';

import React from 'react';
import { CreditCard, Send, CheckCircle2 } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { CardTransactionItem } from "./page";

interface CardTransactionCardProps {
  transaction: CardTransactionItem;
  onClaimExpense: (id: string, item: CardTransactionItem) => void;
}

export function CardTransactionCard({ transaction, onClaimExpense }: CardTransactionCardProps) {
  const { t, formatCurrency } = useLanguage();

  return (
    <div className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl space-y-3">
      <div className="flex justify-between items-center">
        <div className="font-bold flex items-center gap-2">
          <CreditCard className="w-4 h-4 text-blue-500" />
          <span>{transaction.merchant_name}</span> ({transaction.card_no})
          {transaction.categoryRecommendation && (
            <span className={`px-2 py-0.5 rounded text-[10px] ${transaction.deductibleStatus === 'DEDUCTIBLE' ? 'bg-emerald-500/10 text-emerald-500 font-bold' : 'bg-rose-500/10 text-rose-500 font-bold'}`}>
              {transaction.categoryRecommendation}
            </span>
          )}
        </div>
        <span className="text-neutral-400">{t('승인일시')}: <strong>{transaction.approved_at}</strong></span>
      </div>

      <div className="flex justify-between items-center pt-1">
        <div>{t('결제 금액')}: <strong className="text-sm text-neutral-900 dark:text-white font-mono">{formatCurrency(transaction.amount)}</strong></div>
        {transaction.claimStatus === 'APPROVAL_NEEDED' ? (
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
