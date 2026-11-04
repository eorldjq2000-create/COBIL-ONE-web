"use client";

import React from 'react';
import { Coins, ArrowRight, Layers } from 'lucide-react';
import { UsageTokensData } from './overviewTypes';
import { formatNumber, formatDateSafe } from './overviewUtils';

interface UsageTokensCardProps {
  data?: UsageTokensData;
  error?: string;
  onViewSubscription?: () => void;
}

export default function UsageTokensCard({ data, error, onViewSubscription }: UsageTokensCardProps) {
  if (error) {
    return (
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-xl border border-red-200 dark:border-red-900/50 shadow-sm">
        <h4 className="text-sm font-bold text-red-600 dark:text-red-400 flex items-center gap-2">
          <Coins className="w-4 h-4" /> 사용량 & AI 토큰
        </h4>
        <p className="mt-3 text-xs text-neutral-500">사용량 및 토큰 정보를 불러오지 못했습니다.</p>
      </div>
    );
  }

  const lots = data?.tokenLots || [];
  const transactions = data?.transactions || [];

  const totalRemaining = lots.reduce((acc, cur) => acc + (cur.remaining || 0), 0);
  const totalGranted = lots.reduce((acc, cur) => acc + (cur.granted || 0), 0);

  return (
    <div className="bg-white dark:bg-neutral-900 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 shadow-sm flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between pb-3 border-b border-neutral-100 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <Coins className="w-4 h-4 text-amber-500" />
            <h4 className="text-sm font-bold text-neutral-900 dark:text-white">사용량 & AI 토큰</h4>
          </div>
          {onViewSubscription && (
            <button
              onClick={onViewSubscription}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
            >
              제어하기 <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <div className="bg-neutral-50 dark:bg-neutral-800/50 p-3 rounded-lg">
            <span className="text-xs text-neutral-500">잔여 토큰 잔액</span>
            <div className="mt-1 text-base font-extrabold text-indigo-600 dark:text-indigo-400">
              {formatNumber(totalRemaining)}
            </div>
            <span className="text-[10px] text-neutral-400">총 지급: {formatNumber(totalGranted)}</span>
          </div>

          <div className="bg-neutral-50 dark:bg-neutral-800/50 p-3 rounded-lg">
            <span className="text-xs text-neutral-500 flex items-center gap-1">
              <Layers className="w-3 h-3" /> 보유 묶음(Lots)
            </span>
            <div className="mt-1 text-base font-bold text-neutral-900 dark:text-white">
              {lots.length}개
            </div>
            <span className="text-[10px] text-neutral-400">활성 묶음 기준</span>
          </div>
        </div>

        <div className="mt-3">
          <span className="text-xs font-semibold text-neutral-500 block mb-1.5">최근 원장 트랜잭션</span>
          {transactions.length === 0 ? (
            <div className="text-xs text-neutral-400 py-3 text-center bg-neutral-50 dark:bg-neutral-800/50 rounded-lg">
              최근 트랜잭션 내역이 없습니다.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-[120px] overflow-y-auto pr-1">
              {transactions.slice(0, 4).map((tx) => (
                <div
                  key={tx.id}
                  className="flex items-center justify-between text-xs p-2 bg-neutral-50 dark:bg-neutral-800/40 rounded-lg border border-neutral-100 dark:border-neutral-800"
                >
                  <div className="flex flex-col">
                    <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                      {tx.description || tx.type}
                    </span>
                    <span className="text-[10px] text-neutral-400">{formatDateSafe(tx.created_at)}</span>
                  </div>
                  <span className={`text-xs font-bold ${tx.amount < 0 ? 'text-red-500' : 'text-green-600'}`}>
                    {tx.amount > 0 ? `+${formatNumber(tx.amount)}` : formatNumber(tx.amount)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
