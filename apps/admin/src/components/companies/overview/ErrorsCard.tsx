"use client";

import React from 'react';
import { AlertCircle, ArrowRight } from 'lucide-react';
import Link from 'next/link';
import { SystemErrorItem } from './overviewTypes';
import { formatDateSafe } from './overviewUtils';

interface ErrorsCardProps {
  data?: SystemErrorItem[];
  error?: string;
  company_code: string;
}

export default function ErrorsCard({ data, error }: ErrorsCardProps) {
  if (error) {
    return (
      <div className="bg-white dark:bg-neutral-900 p-5 rounded-xl border border-red-200 dark:border-red-900/50 shadow-sm">
        <h4 className="text-sm font-bold text-red-600 dark:text-red-400 flex items-center gap-2">
          <AlertCircle className="w-4 h-4" /> 최근 발생 오류
        </h4>
        <p className="mt-3 text-xs text-neutral-500">시스템 오류 로그를 불러오지 못했습니다.</p>
      </div>
    );
  }

  const errors = data || [];

  return (
    <div className="bg-white dark:bg-neutral-900 p-5 rounded-xl border border-neutral-200 dark:border-neutral-800 shadow-sm flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between pb-3 border-b border-neutral-100 dark:border-neutral-800">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-500" />
            <h4 className="text-sm font-bold text-neutral-900 dark:text-white">최근 발생 오류</h4>
          </div>
          <Link
            href="/admin-logs/errors"
            className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 hover:underline flex items-center gap-1"
          >
            전체 보기 <ArrowRight className="w-3 h-3" />
          </Link>
        </div>

        <div className="mt-3">
          {errors.length === 0 ? (
            <div className="text-xs text-neutral-400 py-6 text-center bg-neutral-50 dark:bg-neutral-800/50 rounded-lg">
              최근 발생한 시스템 오류가 없습니다.
            </div>
          ) : (
            <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1">
              {errors.map((err) => (
                <div
                  key={err.id}
                  className="p-2.5 bg-rose-50/50 dark:bg-rose-950/20 rounded-lg border border-rose-100 dark:border-rose-900/30 flex flex-col gap-1"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-medium text-rose-900 dark:text-rose-300 line-clamp-2">
                      {err.message}
                    </span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300 shrink-0">
                      {err.count}회
                    </span>
                  </div>
                  <div className="flex items-center justify-between text-[10px] text-neutral-400 mt-0.5">
                    <span className="truncate max-w-[180px]">{err.url || '경로 없음'}</span>
                    <span>{formatDateSafe(err.last_seen_at)}</span>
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
