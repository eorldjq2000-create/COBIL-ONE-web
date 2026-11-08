"use client";

import React, { useState, useMemo, useCallback } from 'react';
import { Play, FileText, Loader2, RefreshCw } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { toast } from 'sonner';
import { useV2List } from '@/hooks/v2/useV2List';
import { useV2Mutation } from '@/hooks/v2/useV2Mutation';
import { ForecastMethod, ItemForecastResult } from '@/lib/forecast/types';
import { METHOD_LABELS } from '@/lib/forecast/backtest';
import ForecastTable from './ForecastTable';
import ForecastEvidenceChart from './ForecastEvidenceChart';

interface ForecastBucketRow {
  id?: string;
  forecast_id: string;
  item_id: string;
  bucket_date: string;
  quantity: string;
  confidence?: string;
}

interface ItemRow {
  id: string;
  name?: string;
  sku?: string;
}

export default function ForecastContainer() {
  const { t } = useLanguage();
  const [targetMonth, setTargetMonth] = useState('2026-11');
  const [selectedAlgorithm, setSelectedAlgorithm] = useState('');
  const [horizonStart, setHorizonStart] = useState('');
  const [horizonEnd, setHorizonEnd] = useState('');
  const [selectedItem, setSelectedItem] = useState<ItemForecastResult | null>(null);

  const { data: bucketData, loading, refetch } = useV2List<ForecastBucketRow>('forecast-buckets');
  const { data: itemsData } = useV2List<ItemRow>('items');

  const { mutate: createForecast, loading: running } = useV2Mutation('demand-forecasts');
  const { mutate: createMpsPlan, loading: proposing } = useV2Mutation('mps-plans');

  const items: ItemForecastResult[] = useMemo(() => {
    const buckets = bucketData || [];
    const itemMap = new Map((itemsData || []).map((it: ItemRow) => [it.id, it]));
    const grouped = new Map<string, ForecastBucketRow[]>();

    for (const b of buckets) {
      const list = grouped.get(b.item_id) || [];
      list.push(b);
      grouped.set(b.item_id, list);
    }

    return Array.from(grouped.entries()).map(([itemId, rows]): ItemForecastResult => {
      const it = itemMap.get(itemId);
      const forecastEntries = rows.map((r) => ({
        month: r.bucket_date,
        qty: Number(r.quantity) || 0,
      }));
      const method = (selectedAlgorithm as ForecastMethod) || 'INSUFFICIENT_DATA';
      const methodName = selectedAlgorithm
        ? (METHOD_LABELS[selectedAlgorithm as ForecastMethod] || selectedAlgorithm)
        : '-';
      return {
        itemId,
        itemName: it?.name || it?.sku || itemId,
        selectedMethod: method,
        methodName,
        historyMonths: 0,
        history: [],
        status: 'OK',
        forecast: forecastEntries,
        mape: rows[0]?.confidence ? Number(rows[0].confidence) : null,
      };
    });
  }, [bucketData, itemsData, selectedAlgorithm]);

  const handleRunForecast = useCallback(async () => {
    if (!selectedAlgorithm) return;
    try {
      await createForecast({
        version_no: `FC-${targetMonth}-${Date.now().toString(36)}`,
        basis_at: new Date().toISOString(),
        algorithm_version: selectedAlgorithm,
      });
      toast.success(t('수요예측 계산이 성공적으로 완료되었습니다.'));
      refetch();
    } catch (err: unknown) {
      console.error(err);
      toast.error(t('수요예측 실행 중 오류가 발생했습니다.'));
    }
  }, [createForecast, targetMonth, selectedAlgorithm, refetch, t]);

  const handleCreateMpsDraft = useCallback(async () => {
    if (!horizonStart || !horizonEnd) return;
    try {
      await createMpsPlan({
        version_no: `MPS-${targetMonth}-${Date.now().toString(36)}`,
        horizon_start: horizonStart,
        horizon_end: horizonEnd,
      });
      toast.success(t('MPS 초안(DRAFT)으로 등록되었습니다.'));
    } catch (err: unknown) {
      console.error(err);
      toast.error(t('MPS 초안 생성 중 오류가 발생했습니다.'));
    }
  }, [createMpsPlan, targetMonth, horizonStart, horizonEnd, t]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-white">{t('수요예측')}</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('과거 수주 이력 기반 최적 모델 자동 선정 및 MPS 초안 연계')}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="month"
            aria-label={t('조회 월 선택')}
            value={targetMonth}
            onChange={(e) => setTargetMonth(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-slate-200"
          />
          <select
            aria-label={t('예측 방법 선택')}
            value={selectedAlgorithm}
            onChange={(e) => setSelectedAlgorithm(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-slate-200"
          >
            <option value="">{t('알고리즘 선택')}</option>
            <option value="SES">{t("SES (단순지수평활)")}</option>
            <option value="MA">{t("MA (이동평균)")}</option>
            <option value="WMA">{t("WMA (가중이동평균)")}</option>
            <option value="SEASONAL">{t("SEASONAL (계절지수법)")}</option>
          </select>
          <input
            type="date"
            aria-label={t('계획 시작일')}
            value={horizonStart}
            onChange={(e) => setHorizonStart(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-slate-200"
          />
          <input
            type="date"
            aria-label={t('계획 종료일')}
            value={horizonEnd}
            onChange={(e) => setHorizonEnd(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700 dark:border-neutral-700 dark:bg-neutral-800 dark:text-slate-200"
          />
          <button
            onClick={() => refetch()}
            disabled={loading}
            aria-label={t('새로고침')}
            className="rounded-lg border border-slate-300 bg-white p-2 text-slate-600 hover:bg-slate-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-slate-300"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={handleRunForecast}
            disabled={running || !selectedAlgorithm}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white shadow hover:bg-indigo-700 disabled:opacity-50"
          >
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {t('예측 실행')}
          </button>
          <button
            onClick={handleCreateMpsDraft}
            disabled={proposing || !horizonStart || !horizonEnd}
            className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-medium text-white shadow hover:bg-emerald-700 disabled:opacity-50"
          >
            {proposing ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
            {t('MPS 초안 만들기')}
          </button>
        </div>
      </div>
      <ForecastTable
        items={items}
        selectedItem={selectedItem}
        onSelectItem={setSelectedItem}
      />
      <ForecastEvidenceChart item={selectedItem} />
    </div>
  );
}
