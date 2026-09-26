"use client";

import React from 'react';
import { useLanguage } from "@/contexts/LanguageContext";
import { nonTaxable } from '@/lib/payroll/incomeTax';

interface PayStubSummaryRowsProps {
  currentTaxable: number;
  currentMeals: number;
  currentTotalPay: number;
  currentTotalDeduction: number;
  currentNetPay: number;
}

export default function PayStubSummaryRows({
  currentTaxable,
  currentMeals,
  currentTotalPay,
  currentTotalDeduction,
  currentNetPay,
}: PayStubSummaryRowsProps) {
  const { t, formatCurrency } = useLanguage();

  return (
    <>
      <tr>
        <th className="border border-black bg-gray-50 p-2 font-bold">{t('과세합계')}</th>
        <td className="border border-black p-2 text-right pr-4 font-bold">{formatCurrency(Number(currentTaxable))}</td>
        <th className="border border-black bg-gray-50 p-2 font-bold">{t('비과세합계')}</th>
        <td className="border border-black p-2 text-right pr-4 font-bold">{formatCurrency(nonTaxable({ meals: Number(currentMeals) }).totalNonTaxable)}</td>
      </tr>
      <tr>
        <th className="border border-black bg-gray-100 p-2 font-bold">{t('지급합계')}</th>
        <td className="border border-black p-2 text-right pr-4 font-bold text-blue-700">{formatCurrency(Number(currentTotalPay))}</td>
        <th className="border border-black bg-gray-100 p-2 font-bold">{t('공제합계')}</th>
        <td className="border border-black p-2 text-right pr-4 font-bold text-red-600">{formatCurrency(Number(currentTotalDeduction))}</td>
      </tr>
      <tr>
        <th className="border border-black bg-gray-200 p-3 font-bold" colSpan={2}>{t('실지급액')}</th>
        <td className="border border-black p-3 text-right pr-4 font-bold text-lg text-indigo-700" colSpan={2}>
          {formatCurrency(Number(currentNetPay))}
        </td>
      </tr>
    </>
  );
}
