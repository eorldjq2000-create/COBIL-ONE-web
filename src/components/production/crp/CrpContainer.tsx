"use client";

import React, { useState, useCallback, useMemo, useRef } from 'react';
import { Play, RefreshCw, Loader2 } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { useV2List } from '@/hooks/v2/useV2List';
import { v2Fetch } from '@/lib/v2/client';
import { CrpHeatmapCell } from '@/lib/production/crp/types';
import CrpHeatmap from './CrpHeatmap';
import CrpOverloadDetail from './CrpOverloadDetail';
import CrpNoticeBanner from './CrpNoticeBanner';

interface CrpLoadItem {
  id?: string;
  crp_run_id: string;
  work_center_id: string;
  bucket_date: string;
  capacity_minutes: string;
  load_minutes: string;
}

export default function CrpContainer() {
  const { t } = useLanguage();
  const tRef = useRef(t);
  tRef.current = t;
  const idemRef = useRef<{ sig: string; key: string } | null>(null);
  const { appUser } = useAuth();
  const companyId = appUser?.company_code || 'COMP_A';
  const branchId = appUser?.branch || null;
  const context = useMemo(() => ({ companyId, branchId }), [companyId, branchId]);

  const [startDate, setStartDate] = useState('2026-11-01');
  const [endDate, setEndDate] = useState('2026-12-31');
  const [bucketType, setBucketType] = useState<'WEEK' | 'DAY'>('WEEK');
  const [running, setRunning] = useState(false);
  const [selectedCell, setSelectedCell] = useState<CrpHeatmapCell | null>(null);

  const { data: loadsData, loading, refetch } = useV2List<CrpLoadItem>('crp-loads', {}, context);
  const { data: mrpRunsData } = useV2List<{ id: string }>('mrp-runs', {}, context);
  const mrpRunId = mrpRunsData?.[0]?.id;
  const canCalculate = Boolean(mrpRunId) && !running;

  const { workcenters, buckets, cells } = useMemo(() => {
    const items = loadsData || [];
    const wcSet = new Set<string>();
    const bSet = new Set<string>();
    const mappedCells: CrpHeatmapCell[] = items.map((i: CrpLoadItem) => {
      wcSet.add(i.work_center_id);
      bSet.add(i.bucket_date);
      const load = Number(i.load_minutes || 0);
      const cap = Number(i.capacity_minutes || 0);
      const util = cap > 0 ? Math.round((load / cap) * 100) : (load > 0 ? 999 : 0);
      const status: CrpHeatmapCell['status'] = util > 100 ? 'OVERLOAD' : util > 80 ? 'WARNING' : 'NORMAL';
      return {
        workcenter: i.work_center_id, bucket: i.bucket_date, bucket_label: i.bucket_date,
        start_date: i.bucket_date, end_date: i.bucket_date,
        load_min: load, capacity_min: cap, util, status, contributing_orders: [],
      };
    });
    return { workcenters: Array.from(wcSet), buckets: Array.from(bSet), cells: mappedCells };
  }, [loadsData]);

  const handleCalculate = useCallback(async () => {
    if (!mrpRunId) {
      toast.error(tRef.current('MRP 실행 이력이 없어 계산할 수 없습니다.'));
      return;
    }
    const method = 'POST';
    const path = '/api/v2/engines/crp/run';
    const bodyStr = JSON.stringify({
      mrp_run_id: mrpRunId, start_date: startDate, end_date: endDate,
      bucket_type: bucketType, utilization_rate: 85,
    });
    const sig = JSON.stringify([method, path, bodyStr]);
    if (!idemRef.current || idemRef.current.sig !== sig) {
      idemRef.current = { sig, key: crypto.randomUUID() };
    }
    const idempotencyKey = idemRef.current.key;
    setRunning(true);
    try {
      await v2Fetch(path, {
        method, companyId, branchId,
        headers: { 'Idempotency-Key': idempotencyKey },
        body: bodyStr,
      });
      idemRef.current = null;
      toast.success(tRef.current('능력소요계획 계산이 성공적으로 완료되었습니다.'));
      refetch();
    } catch (err: unknown) {
      console.error(err);
      toast.error(tRef.current('능력계획 계산 중 오류가 발생했습니다.'));
    } finally {
      setRunning(false);
    }
  }, [mrpRunId, companyId, branchId, startDate, endDate, bucketType, refetch]);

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
            type="date" aria-label={t('시작일 선택')} value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-slate-200"
          />
          <span className="text-slate-400">~</span>
          <input
            type="date" aria-label={t('종료일 선택')} value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-slate-200"
          />
          <select
            aria-label={t('조회 단위 선택')} value={bucketType}
            onChange={(e) => setBucketType(e.target.value as 'WEEK' | 'DAY')}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-slate-200"
          >
            <option value="WEEK">{t('주')}</option>
            <option value="DAY">{t('일')}</option>
          </select>
          <button
            onClick={() => refetch()} disabled={loading} aria-label={t('새로고침')}
            className="rounded-lg border border-slate-300 bg-white p-2 text-slate-600 hover:bg-slate-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-slate-300"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={handleCalculate} disabled={!canCalculate}
            title={!mrpRunId ? t('MRP 실행 이력이 없어 계산할 수 없습니다.') : t('계산')}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white shadow hover:bg-indigo-700 disabled:opacity-50"
          >
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {t('계산')}
          </button>
        </div>
      </div>
      {!mrpRunId && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/40 dark:text-amber-300">
          {t('MRP 실행 이력이 없어 능력소요계획(CRP)을 계산할 수 없습니다.')}
        </div>
      )}
      <CrpNoticeBanner missingList={[]} />
      <CrpHeatmap workcenters={workcenters} buckets={buckets} cells={cells} selectedCell={selectedCell} onSelectCell={setSelectedCell} />
      <CrpOverloadDetail cell={selectedCell} />
    </div>
  );
}
