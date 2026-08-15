"use client";

import React from 'react';
import { FileText } from "lucide-react";
import { LedgerCalculationResult } from './types';

interface GeneralLedgerTableProps {
  isLoading: boolean;
  selectedAccountCode: string;
  ledgerData: LedgerCalculationResult | null;
  startDate: string;
  endDate: string;
  today: string;
  isRecentWeek: boolean;
  formatCurrency: (val: any) => string;
  t: (key: string) => string;
}

export function GeneralLedgerTable({
  isLoading,
  selectedAccountCode,
  ledgerData,
  startDate,
  endDate,
  today,
  isRecentWeek,
  formatCurrency,
  t
}: GeneralLedgerTableProps) {
  if (isLoading) {
    return <div className="p-12 text-center text-gray-500">{t('데이터를 불러오는 중입니다...')}</div>;
  }

  if (!selectedAccountCode) {
    return (
      <div className="bg-white dark:bg-neutral-900 rounded-2xl p-12 border border-gray-200 dark:border-neutral-800 flex flex-col items-center justify-center text-center shadow-sm">
        <FileText className="w-12 h-12 text-gray-300 dark:text-neutral-700 mb-4" />
        <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-2">{t('조회할 계정과목을 선택해주세요')}</h3>
        <p className="text-gray-500 dark:text-gray-400">
          {t('상단 드롭다운에서 조회할 계정과목을 선택하면 해당 장부 내역이 나타납니다.')}
        </p>
      </div>
    );
  }

  if (!ledgerData) {
    return <div className="p-12 text-center text-gray-500">{t('계정과목 정보에 오류가 있습니다.')}</div>;
  }

  return (
    <div className="bg-white dark:bg-neutral-900 rounded-2xl shadow-sm border border-gray-200 dark:border-neutral-800 overflow-hidden">
      <div className="bg-gray-50 dark:bg-neutral-800/50 p-4 border-b border-gray-200 dark:border-neutral-800 flex flex-wrap gap-4 justify-between items-center">
        <div>
          <h3 className="text-lg font-bold text-gray-900 dark:text-white">
            [{ledgerData.accountInfo.code}] {ledgerData.accountInfo.name} {t('원장')}
          </h3>
          <p className="text-sm text-gray-500 mt-1">
            {t('조회 기간:')} {isRecentWeek ? t('최근 1주일') : (startDate === endDate && startDate === today ? t('당일') : `${startDate} ~ ${endDate}`)}
          </p>
        </div>
        <div className="flex gap-4">
          <div className="text-right">
            <div className="text-xs text-gray-500 font-medium">{t('전기(조회시작전) 이월잔액')}</div>
            <div className="font-bold text-gray-700 dark:text-gray-300">{formatCurrency(ledgerData.carriedForwardBalance)}</div>
          </div>
          <div className="text-right border-l border-gray-300 dark:border-neutral-700 pl-4">
            <div className="text-xs text-indigo-600 dark:text-indigo-400 font-medium">{t('조회 종료일 최종잔액')}</div>
            <div className="font-bold text-lg text-indigo-700 dark:text-indigo-300">{formatCurrency(ledgerData.finalBalance)}</div>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead className="text-xs text-gray-700 uppercase bg-gray-100 dark:bg-neutral-800 dark:text-gray-300 border-b border-gray-200 dark:border-neutral-700">
            <tr>
              <th className="px-5 py-3 font-semibold">{t('일자')}</th>
              <th className="px-5 py-3 font-semibold">{t('적요 / 거래처')}</th>
              <th className="px-5 py-3 font-semibold text-right">{t('차변(증가)')}</th>
              <th className="px-5 py-3 font-semibold text-right">{t('대변(감소)')}</th>
              <th className="px-5 py-3 font-semibold text-right text-indigo-700 dark:text-indigo-400">{t('잔액')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-200 dark:divide-neutral-800">
            {startDate && (
              <tr className="bg-orange-50/50 dark:bg-orange-900/10">
                <td className="px-5 py-3 text-gray-500">{t('이전')}</td>
                <td className="px-5 py-3 font-medium text-gray-700 dark:text-gray-300">{t('전기(조회일 이전) 이월잔액')}</td>
                <td className="px-5 py-3 text-right text-gray-400">-</td>
                <td className="px-5 py-3 text-right text-gray-400">-</td>
                <td className="px-5 py-3 text-right font-bold text-gray-900 dark:text-white">
                  {ledgerData.carriedForwardBalance.toLocaleString()}
                </td>
              </tr>
            )}
            
            {ledgerData.displayLines.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-6 py-12 text-center text-gray-500">
                  {t('조회 기간 내에 발생한 거래 내역이 없습니다.')}
                </td>
              </tr>
            ) : ledgerData.displayLines.map((line, idx) => (
              <tr key={`${line.entryId}-${idx}`} className="hover:bg-gray-50 dark:hover:bg-neutral-800/50 transition-colors">
                <td className="px-5 py-3 whitespace-nowrap text-gray-600 dark:text-gray-400">{line.date}</td>
                <td className="px-5 py-3">
                  <div className="font-medium text-gray-900 dark:text-white">{line.description}</div>
                  {line.client_name && <div className="text-xs text-gray-500 mt-0.5">{line.client_name}</div>}
                </td>
                <td className="px-5 py-3 text-right font-medium text-blue-600 dark:text-blue-400">
                  {line.debit > 0 ? line.debit.toLocaleString() : '-'}
                </td>
                <td className="px-5 py-3 text-right font-medium text-red-600 dark:text-red-400">
                  {line.credit > 0 ? line.credit.toLocaleString() : '-'}
                </td>
                <td className="px-5 py-3 text-right font-bold text-gray-900 dark:text-white bg-indigo-50/30 dark:bg-indigo-900/10">
                  {line.balance.toLocaleString()}
                </td>
              </tr>
            ))}
            
            <tr className="bg-gray-100 dark:bg-neutral-800 font-bold border-t-2 border-gray-300 dark:border-neutral-700">
              <td colSpan={2} className="px-5 py-3 text-center">{t('조회 기간 합계 (누계)')}</td>
              <td className="px-5 py-3 text-right text-blue-700 dark:text-blue-400">{ledgerData.periodDebit.toLocaleString()}</td>
              <td className="px-5 py-3 text-right text-red-700 dark:text-red-400">{ledgerData.periodCredit.toLocaleString()}</td>
              <td className="px-5 py-3 text-right text-indigo-700 dark:text-indigo-400">{ledgerData.finalBalance.toLocaleString()}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}
