"use client";

import React from 'react';
import { Receipt, ArrowRight, CornerDownRight } from 'lucide-react';
import Link from 'next/link';
import { PaymentsData } from './overviewTypes';
import { formatWon, formatDateSafe } from './overviewUtils';

interface PaymentsCardProps {
  data?: PaymentsData;
  error?: string;
  company_code: string;
}

export default function PaymentsCard({ data, error, company_code }: PaymentsCardProps) {
  if (error) {
    return (
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-xl border border-red-200 dark:border-red-900/50 shadow-sm">
        <h4 className="text-sm font-bold text-red-600 dark:text-red-400 flex items-center gap-2">
          <Receipt className="w-4 h-4" /> 결제 & 환불
        </h4>
        <p className="mt-3 text-xs text-neutral-500">결제 및 환불 내역을 불러오지 못했습니다.</p>
      </div>
    );
  }

  const payments = data?.payments || [];
  const subRefunds = data?.subscriptionRefunds || [];
  const tokRefunds = data?.tokenRefunds || [];
  const hasRefunds = subRefunds.length > 0 || tokRefunds.length > 0;

  return (
    <div className="bg-white dark:bg-neutral-900 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 shadow-sm flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between pb-3 border-b border-neutral-100 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <Receipt className="w-4 h-4 text-emerald-500" />
            <h4 className="text-sm font-bold text-neutral-900 dark:text-white">결제 & 환불</h4>
          </div>
          <Link
            href={`/payments?search=${company_code}`}
            className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
          >
            전체 보기 <ArrowRight className="w-3 h-3" />
          </Link>
        </div>

        <div className="mt-3 space-y-2">
          <span className="text-xs font-semibold text-neutral-500">최근 결제 내역</span>
          {payments.length === 0 ? (
            <div className="text-xs text-neutral-400 py-3 text-center bg-neutral-50 dark:bg-neutral-800/50 rounded-lg">
              결제 내역이 없습니다.
            </div>
          ) : (
            <div className="space-y-1.5 max-h-[140px] overflow-y-auto pr-1">
              {payments.slice(0, 5).map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between text-xs p-2 bg-neutral-50 dark:bg-neutral-800/40 rounded-lg border border-neutral-100 dark:border-neutral-800"
                >
                  <div className="flex flex-col">
                    <span className="font-bold text-neutral-900 dark:text-white">
                      {formatWon(p.amount)}
                    </span>
                    <span className="text-[11px] text-neutral-400">
                      {formatDateSafe(p.paid_at || p.created_at)}
                    </span>
                  </div>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                    p.status === 'success' || p.status === 'PAID'
                      ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                      : 'bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400'
                  }`}>
                    {p.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {hasRefunds && (
          <div className="mt-3 pt-3 border-t border-neutral-100 dark:border-neutral-800">
            <span className="text-xs font-semibold text-amber-600 dark:text-amber-400 flex items-center gap-1 mb-1.5">
              <CornerDownRight className="w-3 h-3" /> 환불 요청 건
            </span>
            <div className="space-y-1">
              {subRefunds.slice(0, 2).map((r) => (
                <div key={r.id} className="flex justify-between items-center text-xs p-1.5 bg-amber-50/50 dark:bg-amber-900/10 rounded border border-amber-200/50 dark:border-amber-900/30">
                  <span className="text-[11px] text-neutral-600 dark:text-neutral-300">구독 환불: {formatWon(r.amount)}</span>
                  <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300">{r.status}</span>
                </div>
              ))}
              {tokRefunds.slice(0, 2).map((r) => (
                <div key={r.id} className="flex justify-between items-center text-xs p-1.5 bg-amber-50/50 dark:bg-amber-900/10 rounded border border-amber-200/50 dark:border-amber-900/30">
                  <span className="text-[11px] text-neutral-600 dark:text-neutral-300">토큰 환불: {formatWon(r.quote_won)}</span>
                  <span className="text-[10px] font-bold text-amber-700 dark:text-amber-300">{r.status}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
