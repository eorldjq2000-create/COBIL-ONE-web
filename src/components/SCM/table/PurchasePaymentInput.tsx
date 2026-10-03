"use client";

import React, { useState, useEffect } from "react";
import { useLanguage } from "@/contexts/LanguageContext";
import { CheckCircle2, RotateCcw, CreditCard } from "lucide-react";

export interface PurchasePaymentInputProps {
  orderId: string;
  totalAmount: number;
  paidAmount?: number;
  isPaid: boolean;
  paymentSeq?: number;
  disabled?: boolean;
  onPay: (amount: number) => Promise<void> | void;
  onCancelPayment: () => Promise<void> | void;
}

export default function PurchasePaymentInput({
  totalAmount,
  paidAmount = 0,
  isPaid,
  paymentSeq = 0,
  disabled = false,
  onPay,
  onCancelPayment,
}: PurchasePaymentInputProps) {
  const { t, formatCurrency } = useLanguage();
  const unpaidBalance = Math.max(0, totalAmount - (paidAmount || 0));
  const [payAmount, setPayAmount] = useState<number>(unpaidBalance);

  useEffect(() => {
    setPayAmount(unpaidBalance);
  }, [unpaidBalance]);

  const handlePayClick = async () => {
    if (payAmount <= 0 || payAmount > unpaidBalance) return;
    await onPay(payAmount);
  };

  const handleCancelClick = async () => {
    await onCancelPayment();
  };

  const isFullyPaid = isPaid || unpaidBalance === 0;
  const hasHistory = paymentSeq > 0 || paidAmount > 0;

  return (
    <div className="p-3 bg-neutral-50 dark:bg-neutral-800/40 rounded-2xl border border-neutral-200 dark:border-neutral-800 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-xs font-bold text-neutral-700 dark:text-neutral-200">
          <CreditCard className="w-4 h-4 text-blue-600" />
          <span>{t('대금 지급 관리')}</span>
        </div>
        <div className="flex items-center gap-2 text-xs">
          {hasHistory && (
            <span className="text-neutral-500 font-medium">
              {t('기지급액')}: <strong className="font-mono text-neutral-800 dark:text-neutral-200">{formatCurrency(paidAmount)}</strong>
            </span>
          )}
          <span className={unpaidBalance > 0 ? "text-amber-600 font-semibold" : "text-emerald-600 font-semibold"}>
            {t('미지급 잔액')}: <strong className="font-mono">{formatCurrency(unpaidBalance)}</strong>
          </span>
        </div>
      </div>

      {isFullyPaid ? (
        <div
          className="flex items-center justify-between p-2.5 bg-emerald-50 dark:bg-emerald-950/30
            border border-emerald-200 dark:border-emerald-800 rounded-xl"
        >
          <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300">
            <CheckCircle2 className="w-4 h-4" />
            <span>{t('전액 지급 완료')}</span>
          </div>
          {hasHistory && (
            <button
              type="button"
              disabled={disabled}
              onClick={handleCancelClick}
              className="px-2.5 py-1 text-xs font-bold text-amber-700 hover:text-amber-800 bg-amber-100
                hover:bg-amber-200 border border-amber-300 rounded-lg flex items-center gap-1 transition-colors disabled:opacity-50"
            >
              <RotateCcw className="w-3 h-3" />
              {t('마지막 지급 취소')}
            </button>
          )}
        </div>
      ) : (
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-1">
          <div className="flex-1 flex items-center gap-1.5">
            <input
              type="number"
              min={1}
              max={unpaidBalance}
              disabled={disabled}
              value={payAmount || ""}
              onChange={(e) => {
                const val = Number(e.target.value) || 0;
                setPayAmount(Math.max(0, Math.min(unpaidBalance, val)));
              }}
              placeholder={t('지급액 입력')}
              className="flex-1 px-3 py-1.5 text-xs font-mono rounded-xl border border-neutral-200
                dark:border-neutral-700 bg-white dark:bg-neutral-900 outline-none focus:ring-1 focus:ring-blue-500"
            />
            <button
              type="button"
              disabled={disabled || payAmount === unpaidBalance}
              onClick={() => setPayAmount(unpaidBalance)}
              className="px-2.5 py-1.5 text-xs font-bold bg-neutral-200 hover:bg-neutral-300 dark:bg-neutral-700
                text-neutral-700 dark:text-neutral-200 rounded-xl transition-colors disabled:opacity-40"
            >
              {t('전액')}
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={disabled || payAmount <= 0 || payAmount > unpaidBalance}
              onClick={handlePayClick}
              className="px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700
                rounded-xl shadow-sm transition-colors disabled:opacity-50"
            >
              {t('지급 실행')}
            </button>
            {hasHistory && (
              <button
                type="button"
                disabled={disabled}
                onClick={handleCancelClick}
                className="px-2.5 py-1.5 text-xs font-bold text-amber-700 bg-amber-100 hover:bg-amber-200
                  border border-amber-300 rounded-xl flex items-center gap-1 transition-colors disabled:opacity-50"
              >
                <RotateCcw className="w-3 h-3" />
                {t('마지막 지급 취소')}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
