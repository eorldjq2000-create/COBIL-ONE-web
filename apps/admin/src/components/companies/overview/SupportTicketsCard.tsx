"use client";

import React from 'react';
import { Headphones, ArrowRight, CheckCircle2, Clock } from 'lucide-react';
import Link from 'next/link';
import { SupportTicketItem } from './overviewTypes';
import { formatDateSafe } from './overviewUtils';

interface SupportTicketsCardProps {
  data?: SupportTicketItem[];
  error?: string;
  company_code: string;
}

export default function SupportTicketsCard({ data, error }: SupportTicketsCardProps) {
  if (error) {
    return (
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-xl border border-red-200 dark:border-red-900/50 shadow-sm">
        <h4 className="text-sm font-bold text-red-600 dark:text-red-400 flex items-center gap-2">
          <Headphones className="w-4 h-4" /> 지원 문의 티켓
        </h4>
        <p className="mt-3 text-xs text-neutral-500">문의 내역을 불러오지 못했습니다.</p>
      </div>
    );
  }

  const tickets = data || [];

  return (
    <div className="bg-white dark:bg-neutral-900 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 shadow-sm flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between pb-3 border-b border-neutral-100 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <Headphones className="w-4 h-4 text-sky-500" />
            <h4 className="text-sm font-bold text-neutral-900 dark:text-white">지원 문의 티켓</h4>
          </div>
          <Link
            href="/support-tickets"
            className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
          >
            전체 보기 <ArrowRight className="w-3 h-3" />
          </Link>
        </div>

        <div className="mt-3">
          {tickets.length === 0 ? (
            <div className="text-xs text-neutral-400 py-6 text-center bg-neutral-50 dark:bg-neutral-800/50 rounded-lg">
              접수된 문의 내역이 없습니다.
            </div>
          ) : (
            <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
              {tickets.map((t) => (
                <div
                  key={t.id}
                  className="p-2.5 bg-neutral-50 dark:bg-neutral-800/40 rounded-lg border border-neutral-100 dark:border-neutral-800 flex flex-col gap-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-neutral-900 dark:text-white truncate max-w-[200px]">
                      {t.title}
                    </span>
                    <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded flex items-center gap-1 ${
                      t.status === 'replied' || t.status === 'resolved'
                        ? 'bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400'
                        : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400'
                    }`}>
                      {t.status === 'replied' || t.status === 'resolved' ? (
                        <CheckCircle2 className="w-2.5 h-2.5" />
                      ) : (
                        <Clock className="w-2.5 h-2.5" />
                      )}
                      {t.status === 'replied' ? '답변완료' : '대기중'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-neutral-400">
                    <span>{t.user_email_masked || '-'}</span>
                    <span>{formatDateSafe(t.created_at)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
