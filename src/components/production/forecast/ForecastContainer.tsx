"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { Play, FileText, Loader2, RefreshCw } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiClient } from '@/lib/apiClient';
import { toast } from 'sonner';
import { ItemForecastResult, ForecastRunSnapshot } from '@/lib/forecast/types';
import ForecastTable from './ForecastTable';
import ForecastEvidenceChart from './ForecastEvidenceChart';

export default function ForecastContainer() {
  const { t } = useLanguage();
  const apiFetch = useApiClient();

  const [targetMonth, setTargetMonth] = useState('2026-11');
  const [loading, setLoading] = useState(false);
  const [running, setRunning] = useState(false);
  const [proposing, setProposing] = useState(false);
  const [items, setItems] = useState<ItemForecastResult[]>([]);
  const [selectedItem, setSelectedItem] = useState<ItemForecastResult | null>(null);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());

  const fetchForecast = useCallback(async (month: string) => {
    setLoading(true);
    try {
      const res = await apiFetch(`/api/production/forecast/run?month=${month}`);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || '조회 실패');

      const data: ForecastRunSnapshot | null = body.data;
      if (data && Array.isArray(data.items)) {
        setItems(data.items);
        if (data.items.length > 0) {
          setSelectedItem(data.items[0]);
        }
      } else {
        setItems([]);
        setSelectedItem(null);
      }
    } catch (err: unknown) {
      console.error(err);
      toast.error(t('수요예측 데이터를 불러오지 못했습니다.'));
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    fetchForecast(targetMonth);
  }, [fetchForecast, targetMonth]);

  const handleRunForecast = async () => {
    setRunning(true);
    try {
      const res = await apiFetch('/api/production/forecast/run', {
        method: 'POST',
        body: JSON.stringify({ targetMonth }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || '실행 실패');

      toast.success(t('수요예측 계산이 성공적으로 완료되었습니다.'));
      const data: ForecastRunSnapshot = body.data;
      if (data && Array.isArray(data.items)) {
        setItems(data.items);
        if (data.items.length > 0) setSelectedItem(data.items[0]);
      }
    } catch (err: unknown) {
      console.error(err);
      toast.error(t('수요예측 실행 중 오류가 발생했습니다.'));
    } finally {
      setRunning(false);
    }
  };

  const handleCreateMpsDraft = async () => {
    const selectedItems = items.filter((it) => checkedIds.has(it.itemId) && it.forecast.length > 0);
    if (selectedItems.length === 0) {
      toast.error(t('초안으로 생성할 품목을 선택해주세요.'));
      return;
    }

    setProposing(true);
    try {
      const payloadItems = selectedItems.flatMap((item) =>
        item.forecast.map((f) => ({
          itemId: item.itemId,
          itemName: item.itemName,
          month: f.month,
          qty: f.qty,
        }))
      );

      const res = await apiFetch('/api/production/forecast/to-mps', {
        method: 'POST',
        body: JSON.stringify({ items: payloadItems }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error || 'MPS 초안 생성 실패');

      toast.success(t('선택 품목이 MPS 초안(DRAFT)으로 등록되었습니다.'));
      setCheckedIds(new Set());
    } catch (err: unknown) {
      console.error(err);
      toast.error(t('MPS 초안 생성 중 오류가 발생했습니다.'));
    } finally {
      setProposing(false);
    }
  };

  const handleToggleCheck = (itemId: string) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  };

  const handleToggleCheckAll = () => {
    const eligible = items.filter((it) => it.status === 'OK' && it.forecast.length > 0);
    const allChecked = eligible.length > 0 && eligible.every((it) => checkedIds.has(it.itemId));
    if (allChecked) {
      setCheckedIds(new Set());
    } else {
      setCheckedIds(new Set(eligible.map((it) => it.itemId)));
    }
  };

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
          <button
            onClick={() => fetchForecast(targetMonth)}
            disabled={loading}
            aria-label={t('새로고침')}
            className="rounded-lg border border-slate-300 bg-white p-2 text-slate-600 hover:bg-slate-50 dark:border-neutral-700 dark:bg-neutral-800 dark:text-slate-300"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            onClick={handleRunForecast}
            disabled={running}
            className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-2 text-xs font-medium text-white shadow hover:bg-indigo-700 disabled:opacity-50"
          >
            {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
            {t('예측 실행')}
          </button>
          <button
            onClick={handleCreateMpsDraft}
            disabled={proposing || checkedIds.size === 0}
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
        checkedIds={checkedIds}
        onToggleCheck={handleToggleCheck}
        onToggleCheckAll={handleToggleCheckAll}
      />

      <ForecastEvidenceChart item={selectedItem} />
    </div>
  );
}
