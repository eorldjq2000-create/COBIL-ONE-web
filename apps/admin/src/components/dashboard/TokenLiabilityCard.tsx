'use client';

import { useEffect, useState } from 'react';
import { Coins, AlertTriangle, AlertCircle } from 'lucide-react';
import { formatKstDateTime } from '@/lib/kst';

interface LiabilityData {
  paid_outstanding_won: number;
  paid_outstanding_tokens: number;
  paid_lots: number;
  companies: number;
  computed_at: string | null;
  run_date: string | null;
  threshold_won: number;
  over: boolean;
  stale: boolean;
  empty?: boolean;
}

export function TokenLiabilityCard() {
  const [data, setData] = useState<LiabilityData | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    async function loadData() {
      try {
        const res = await fetch('/api/admin/token-liability');
        if (res.ok) {
          const json = await res.json();
          setData(json);
        }
      } catch {
        // Silently handle error
      } finally {
        setIsLoading(false);
      }
    }
    loadData();
  }, []);

  if (isLoading) {
    return (
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 animate-pulse">
        <div className="h-4 bg-neutral-200 dark:bg-neutral-800 rounded w-1/4 mb-3"></div>
        <div className="h-7 bg-neutral-200 dark:bg-neutral-800 rounded w-1/2"></div>
      </div>
    );
  }

  if (!data || data.empty) {
    return (
      <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5">
        <div className="flex items-center justify-between text-neutral-500 mb-2">
          <span className="text-sm font-semibold flex items-center gap-1.5">
            <Coins className="w-4 h-4 text-neutral-400" />
            유료 토큰 발행잔액
          </span>
          <span className="text-xs px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-500">집계 전</span>
        </div>
        <p className="text-sm text-neutral-400">토큰 발행잔액 크론 스냅샷이 아직 생성되지 않았습니다.</p>
      </div>
    );
  }

  const isOver = data.over;
  const isStale = data.stale;
  const wonAmount = Number(data.paid_outstanding_won) || 0;
  const threshold = data.threshold_won || 2_000_000_000;
  const pct = ((wonAmount / threshold) * 100).toFixed(2);

  if (isOver) {
    return (
      <div className="bg-rose-50/40 dark:bg-rose-950/20 border-2 border-rose-500 dark:border-rose-600 rounded-2xl p-5 transition-all">
        <div className="flex items-center justify-between mb-2">
          <span className="text-sm font-bold text-rose-900 dark:text-rose-200 flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4 text-rose-600" />
            유료 토큰 발행잔액
          </span>
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-rose-600 text-white animate-pulse">
            경고
          </span>
        </div>
        <div className="text-2xl font-black text-rose-700 dark:text-rose-400 tracking-tight">
          {wonAmount.toLocaleString()}원 <span className="text-sm font-medium">— 기준 20억 원 도달</span>
        </div>
        <p className="text-xs font-semibold text-rose-600 dark:text-rose-300 mt-2">
          선불전자지급수단 등록 여부 법률 검토가 필요합니다.
        </p>
      </div>
    );
  }

  return (
    <div className="bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 shadow-sm transition-all">
      <div className="flex items-center justify-between mb-2">
        <span className="text-sm font-semibold text-neutral-700 dark:text-neutral-300 flex items-center gap-1.5">
          <Coins className="w-4 h-4 text-blue-500" />
          유료 토큰 발행잔액
        </span>
        {isStale && (
          <span className="inline-flex items-center gap-1 text-xs px-2 py-0.5 rounded-full bg-neutral-100 text-neutral-600 dark:bg-neutral-800 dark:text-neutral-400">
            <AlertCircle className="w-3 h-3 text-neutral-500" />
            집계 지연 — 토큰 크론 확인
          </span>
        )}
      </div>

      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-bold text-neutral-900 dark:text-white">
          {wonAmount.toLocaleString()}원
        </span>
        <span className="text-xs text-neutral-500">
          · 유료 묶음 {data.paid_lots}개 · {data.companies}개 회사
        </span>
      </div>

      <div className="flex items-center justify-between text-xs text-neutral-500 mt-2 pt-2 border-t border-neutral-100 dark:border-neutral-800/60">
        <span>기준 20억 원의 {pct}%</span>
        <span>집계 {formatKstDateTime(data.computed_at) || data.run_date || '-'}</span>
      </div>
    </div>
  );
}
