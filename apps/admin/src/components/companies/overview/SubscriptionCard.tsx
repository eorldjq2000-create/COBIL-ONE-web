"use client";

import React from 'react';
import { CreditCard, ArrowRight, ShieldCheck, Users, Calendar } from 'lucide-react';
import { SubscriptionData } from './overviewTypes';
import { formatDateSafe } from './overviewUtils';

interface SubscriptionCardProps {
  data?: SubscriptionData;
  error?: string;
  onViewAll?: () => void;
}

export default function SubscriptionCard({ data, error, onViewAll }: SubscriptionCardProps) {
  if (error) {
    return (
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-xl border border-red-200 dark:border-red-900/50 shadow-sm">
        <h4 className="text-sm font-bold text-red-600 dark:text-red-400 flex items-center gap-2">
          <CreditCard className="w-4 h-4" /> 구독 & 플랜
        </h4>
        <p className="mt-3 text-xs text-neutral-500">구독 정보를 불러오지 못했습니다.</p>
      </div>
    );
  }

  const status = data?.subscriptionStatus || 'TRIAL';
  const statusColor = status === 'ACTIVE'
    ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
    : status === 'TRIAL'
    ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400'
    : 'bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400';

  return (
    <div className="bg-white dark:bg-neutral-900 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 shadow-sm flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between pb-3 border-b border-neutral-100 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-indigo-500" />
            <h4 className="text-sm font-bold text-neutral-900 dark:text-white">구독 & 플랜</h4>
          </div>
          {onViewAll && (
            <button
              onClick={onViewAll}
              className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
            >
              전체 보기 <ArrowRight className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="bg-neutral-50 dark:bg-neutral-800/50 p-3 rounded-lg">
            <span className="text-xs text-neutral-500">상태 / 플랜</span>
            <div className="mt-1 flex items-center gap-2">
              <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${statusColor}`}>
                {status}
              </span>
              <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200">
                {data?.planType || 'FREE'}
              </span>
            </div>
          </div>

          <div className="bg-neutral-50 dark:bg-neutral-800/50 p-3 rounded-lg">
            <span className="text-xs text-neutral-500 flex items-center gap-1">
              <Users className="w-3 h-3" /> 최대 인원
            </span>
            <div className="mt-1 text-sm font-bold text-neutral-900 dark:text-white">
              {data?.maxStaff || 5}명
            </div>
          </div>
        </div>

        <div className="mt-3 bg-neutral-50 dark:bg-neutral-800/50 p-3 rounded-lg">
          <div className="flex items-center justify-between text-xs text-neutral-500">
            <span className="flex items-center gap-1"><Calendar className="w-3 h-3" /> 만료일시</span>
            <span className="font-semibold text-neutral-800 dark:text-neutral-200">
              {formatDateSafe(data?.subscription_end_date || data?.trial_ends_at)}
            </span>
          </div>
        </div>

        <div className="mt-3">
          <span className="text-xs text-neutral-500 block mb-1">활성 모듈</span>
          <div className="flex flex-wrap gap-1.5">
            {data?.activeModules && data.activeModules.length > 0 ? (
              data.activeModules.map((m) => (
                <span
                  key={m}
                  className="text-[11px] font-medium bg-neutral-100 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 px-2 py-0.5 rounded-md flex items-center gap-1"
                >
                  <ShieldCheck className="w-3 h-3 text-green-500" />
                  {m}
                </span>
              ))
            ) : (
              <span className="text-xs text-neutral-400">기본 기능 활성화</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
