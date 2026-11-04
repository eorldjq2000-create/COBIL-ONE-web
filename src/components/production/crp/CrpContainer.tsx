"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { Play, RefreshCw, Loader2 } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiClient } from '@/lib/apiClient';
import { toast } from 'sonner';
import { CrpRunSnapshot, CrpHeatmapCell } from '@/lib/production/crp/types';
import CrpHeatmap from './CrpHeatmap';
import CrpOverloadDetail from './CrpOverloadDetail';
import CrpNoticeBanner from './CrpNoticeBanner';

export default function CrpContainer() {
  const { t } = useLanguage();
  const apiFetch = useApiClient();

  const [startDate, setStartDate] = useState('2026-11-01');
  const [endDate, setEndDate] = useState('2026-12-31');
  const [bucketType, setBucketType] = useState<'WEEK' | 'DAY'>('WEEK');
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [snapshot, setSnapshot] = useState<CrpRunSnapshot | null>(null);
  const [selectedCell, setSelectedCell] = useState<CrpHeatmapCell | null>(null);

  const fetchLatestRun = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch('/api/production/crp/run');
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || '조회 실패');

      const data: CrpRunSnapshot | null = body.data;
      if (data) {
        setSnapshot(data);
        if (data.heatmap.length > 0) {
          const firstOverload = data.heatmap.find((c) => c.status === 'OVERLOAD');
          setSelectedCell(firstOverload || data.heatmap[0]);
        }
      }
    } catch (err: unknown) {
      console.error(err);
      toast.error(t('능력계획 데이터를 불러오지 못했습니다.'));
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    fetchLatestRun();
  }, [fetchLatestRun]);

  const handleCalculate = async () => {
    setRunning(true);
    try {
      const res = await apiFetch('/api/production/crp/run', {
        method: 'POST',
        body: JSON.stringify({
          startDate,
          endDate,
          bucketType,
        }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || '계산 실패');

      toast.success(t('능력소요계획 계산이 성공적으로 완료되었습니다.'));
      const data: CrpRunSnapshot = body.data;
      setSnapshot(data);
      if (data.heatmap.length > 0) {
        const firstOverload = data.heatmap.find((c) => c.status === 'OVERLOAD');
        setSelectedCell(firstOverload || data.heatmap[0]);
      }
    } catch (err: unknown) {
      console.error(err);
      toast.error(t('능력계획 계산 중 오류가 발생했습니다.'));
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">{t('능력소요계획(CRP)')}</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('작업장별 기간 부하 및 가용 능력 히트맵 분석')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            aria-label={t('시작일 선택')}
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-slate-200"
          />
          <span className="text-slate-400">~</span>
          <input
            type="date"
            aria-label={t('종료일 선택')}
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-slate-200"
          />
          <select
            aria-label={t('조회 단위 선택')}
            value={bucketType}
            onChange={(e) => setBucketType(e.target.value as 'WEEK' | 'DAY')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-slate-200"
          >
            <option value="WEEK">{t('주')}</option>
            <option value="DAY">{t('일')}</option>
          </select>

          <button
            onClick={fetchLatestRun}
            disabled={loading}
            aria-label={t('새로고침')}
            className="rounded-lg border border-slate-300 bg-white p-2 text-slate-600 hover:bg-slate-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-slate-300"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={handleCalculate}
            disabled={running}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white shadow hover:bg-indigo-700 disabled:opacity-50"
          >
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {t('계산')}
          </button>
        </div>
      </div>

      <CrpNoticeBanner missingList={snapshot?.missing_standard_hours || []} />

      <CrpHeatmap
        workcenters={snapshot?.workcenters || []}
        buckets={snapshot?.buckets || []}
        cells={snapshot?.heatmap || []}
        selectedCell={selectedCell}
        onSelectCell={setSelectedCell}
      />

      <CrpOverloadDetail cell={selectedCell} />
    </div>
  );
}
