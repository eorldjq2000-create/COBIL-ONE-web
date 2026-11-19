"use client";

import React, { useEffect, useState, useCallback } from 'react';
import { Target, TrendingUp, Clock, Percent, Edit3, Check, X } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { formatKstDateTime } from '@/lib/kst';
import { v2Fetch, v2List, v2Mutate } from '@/lib/v2/client';

interface SalesTargetCardProps {
  role?: string;
}

interface TargetData {
  month: string;
  targetRevenue: number | null;
  actualRevenue: number | null;
  achievementRate: number | null;
  snapshotUpdatedAt: string | null;
}

export default function SalesTargetCard({ role }: SalesTargetCardProps) {
  const { t, formatCurrency } = useLanguage();
  const [data, setData] = useState<TargetData | null>(null);
  const [loading, setLoading] = useState(true);
  const [isEditing, setIsEditing] = useState(false);
  const [inputVal, setInputVal] = useState('');
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      setLoading(true);
      const summary = await v2Fetch<any>('/api/v2/sales/summary');
      if (summary?.targets) {
        setData({
          month: new Date().toISOString().slice(0, 7),
          targetRevenue: Number(summary.targets.target || 0),
          actualRevenue: Number(summary.targets.achieved || 0),
          achievementRate: Number(summary.targets.rate || 0),
          snapshotUpdatedAt: new Date().toISOString(),
        });
      }
    } catch {
      // 무시
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleStartEdit = () => {
    setInputVal(data?.targetRevenue ? String(data.targetRevenue) : '');
    setErrorMsg(null);
    setIsEditing(true);
  };

  const isIntegerString = /^\d{1,13}$/.test(inputVal.trim());
  const numValue = isIntegerString ? Number(inputVal.trim()) : NaN;
  const isValid = isIntegerString && Number.isFinite(numValue) && numValue >= 0 && numValue <= 1e12;
  const validationHint = inputVal.trim().length > 0 && !isIntegerString ? t('숫자만 입력하세요') : null;

  const handleSave = async () => {
    const trimmed = inputVal.trim();
    if (!/^\d{1,13}$/.test(trimmed)) {
      setErrorMsg(t('숫자만 입력하세요'));
      return;
    }
    const num = Number(trimmed);
    if (!Number.isFinite(num) || num < 0 || num > 1e12) {
      setErrorMsg(t('0 ~ 1조 원 사이의 금액을 입력하세요.'));
      return;
    }
    try {
      setSaving(true);
      setErrorMsg(null);
      const period = data?.month || new Date().toISOString().slice(0, 7);
      const found = await v2List<{ id: string; row_version: number | string }>('sales-targets', { limit: 1, filters: { target_year: Number(period.slice(0, 4)), target_period: period } });
      const row = found.rows?.[0];
      await v2Mutate(row ? `/api/v2/r/sales-targets/${row.id}` : '/api/v2/r/sales-targets', {
        method: row ? 'PATCH' : 'POST',
        body: JSON.stringify(row ? { target_amount_krw: trimmed, row_version: row.row_version } : { target_year: Number(period.slice(0, 4)), target_period: period, target_amount_krw: trimmed }),
      });
      setIsEditing(false);
      await fetchData();
    } catch (e: any) {
      setErrorMsg(e.message || '저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const isMaster = role === 'master';

  return (
    <div className="w-full bg-white dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 px-4 py-2.5 z-10 shrink-0">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <div className="p-1.5 bg-indigo-50 dark:bg-indigo-900/40 rounded-lg text-indigo-600 dark:text-indigo-400">
            <Target className="w-4 h-4" />
          </div>
          <span className="text-xs font-bold text-neutral-800 dark:text-neutral-200">
            {t('월 영업 목표 및 실적')}
          </span>
          {data?.month && (
            <span className="text-[11px] px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400 font-mono">
              {data.month}
            </span>
          )}
        </div>
        {isMaster && !isEditing && (
          <button
            onClick={handleStartEdit}
            className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-md bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-950/60 dark:hover:bg-indigo-900/60 text-indigo-600 dark:text-indigo-400 font-medium transition"
          >
            <Edit3 className="w-3 h-3" />
            <span>{t('목표 설정')}</span>
          </button>
        )}
      </div>

      {isEditing && (
        <div className="mb-2 p-2 rounded-lg bg-neutral-50 dark:bg-neutral-800/60 border border-neutral-200 dark:border-neutral-700 flex flex-wrap items-center gap-2">
          <input
            type="text"
            value={inputVal}
            onChange={(e) => {
              setInputVal(e.target.value);
              setErrorMsg(null);
            }}
            placeholder={t('목표 금액 입력 (원)')}
            className="flex-1 min-w-[140px] text-xs px-2.5 py-1.5 rounded border border-neutral-300 dark:border-neutral-600 bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white"
          />
          <button
            onClick={handleSave}
            disabled={saving || !isValid}
            className="flex items-center gap-1 text-xs px-2.5 py-1.5 rounded bg-indigo-600 hover:bg-indigo-700 text-white font-medium disabled:opacity-50"
          >
            <Check className="w-3 h-3" />
            <span>{t('저장')}</span>
          </button>
          <button
            onClick={() => setIsEditing(false)}
            disabled={saving}
            className="flex items-center gap-1 text-xs px-2 py-1.5 rounded bg-neutral-200 dark:bg-neutral-700 text-neutral-700 dark:text-neutral-300 font-medium"
          >
            <X className="w-3 h-3" />
            <span>{t('취소')}</span>
          </button>
          {validationHint && <p className="w-full text-[11px] text-amber-600 dark:text-amber-400 mt-1">{validationHint}</p>}
          {errorMsg && <p className="w-full text-[11px] text-red-500 mt-1">{errorMsg}</p>}
        </div>
      )}

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
        <div className="bg-neutral-50 dark:bg-neutral-800/50 rounded-lg p-2 border border-neutral-100 dark:border-neutral-800">
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mb-0.5">{t('이번 달 목표')}</div>
          <div className="font-semibold text-neutral-900 dark:text-white truncate">
            {loading ? '-' : data?.targetRevenue != null ? formatCurrency(data.targetRevenue) : t('목표 미설정')}
          </div>
        </div>

        <div className="bg-neutral-50 dark:bg-neutral-800/50 rounded-lg p-2 border border-neutral-100 dark:border-neutral-800">
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mb-0.5">{t('실적')}</div>
          <div className="font-semibold text-neutral-900 dark:text-white truncate">
            {loading ? '-' : data?.actualRevenue != null ? formatCurrency(data.actualRevenue) : t('집계 전')}
          </div>
        </div>

        <div className="bg-neutral-50 dark:bg-neutral-800/50 rounded-lg p-2 border border-neutral-100 dark:border-neutral-800">
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mb-0.5 flex items-center gap-1">
            <Percent className="w-3 h-3" />
            <span>{t('달성률')}</span>
          </div>
          <div className="font-semibold text-indigo-600 dark:text-indigo-400 truncate">
            {loading ? '-' : data?.achievementRate != null ? `${data.achievementRate}%` : '-'}
          </div>
        </div>

        <div className="bg-neutral-50 dark:bg-neutral-800/50 rounded-lg p-2 border border-neutral-100 dark:border-neutral-800">
          <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mb-0.5 flex items-center gap-1">
            <Clock className="w-3 h-3" />
            <span>{t('스냅샷 갱신 시각')}</span>
          </div>
          <div className="font-medium text-neutral-600 dark:text-neutral-300 text-[11px] truncate">
            {loading ? '-' : data?.snapshotUpdatedAt ? formatKstDateTime(data.snapshotUpdatedAt) : t('집계 전')}
          </div>
        </div>
      </div>
    </div>
  );
}
