"use client";

import React from 'react';
import { AlertTriangle } from 'lucide-react';

interface PricingIncreaseWarningProps {
  autoPayCompanies: number;
}

export default function PricingIncreaseWarning({ autoPayCompanies }: PricingIncreaseWarningProps) {
  if (autoPayCompanies <= 0) return null;

  return (
    <div className="flex items-start gap-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-700 rounded-xl p-4">
      <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
      <div className="text-sm text-amber-800 dark:text-amber-200">
        <p className="font-bold mb-1">가격 인상 경고</p>
        <p>
          자동결제 중인 고객사 <strong>{autoPayCompanies}곳</strong>은{' '}
          결제일 30일 전 고지 및 동의 후에만 새 금액이 적용됩니다.{' '}
          미동의 시 해당 회사의 정기결제가 종료됩니다.
        </p>
      </div>
    </div>
  );
}
