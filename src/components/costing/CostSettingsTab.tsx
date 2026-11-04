'use client';

import React, { useState, useEffect } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';
import { useApiClient } from '@/lib/apiClient';
import type { CostSettings } from '@/lib/costing/types';

export function CostSettingsTab() {
  const { t } = useLanguage();
  const apiFetch = useApiClient();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [laborRate, setLaborRate] = useState<number>(25000);
  const [overheadRate, setOverheadRate] = useState<number>(5000);
  const [accountsText, setAccountsText] = useState<string>('511, 512');
  const [allocationBase, setAllocationBase] = useState<'LABOR_HOURS' | 'LABOR_COST' | 'MACHINE_HOURS'>('LABOR_HOURS');

  useEffect(() => {
    let isMounted = true;
    async function fetchSettings() {
      try {
        const res = await apiFetch('/api/costing/settings');
        if (!res.ok) throw new Error('조회 실패');
        const data = await res.json();
        if (data.settings && isMounted) {
          const s = data.settings as CostSettings;
          setLaborRate(s.labor_rate_per_hour || 25000);
          setOverheadRate(s.overhead_rate_per_hour || 5000);
          setAccountsText((s.overhead_accounts || ['511', '512']).join(', '));
          setAllocationBase(s.allocation_base || 'LABOR_HOURS');
        }
      } catch {
        // 기본값 유지
      } finally {
        if (isMounted) setLoading(false);
      }
    }
    fetchSettings();
    return () => { isMounted = false; };
  }, [apiFetch]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    const accounts = accountsText
      .split(',')
      .map((a) => a.trim())
      .filter(Boolean);

    try {
      const res = await apiFetch('/api/costing/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          labor_rate_per_hour: Number(laborRate),
          overhead_rate_per_hour: Number(overheadRate),
          overhead_accounts: accounts.length > 0 ? accounts : ['511'],
          allocation_base: allocationBase,
        }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || '저장 실패');
      }

      toast.success(t('원가 설정이 저장되었습니다.'));
    } catch {
      toast.error(t('원가 설정 저장 중 오류가 발생했습니다.'));
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-sm text-slate-500">{t('설정을 불러오는 중입니다...')}</div>;
  }

  return (
    <form onSubmit={handleSave} className="max-w-2xl space-y-6 rounded-xl border bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">{t('원가 기준 설정')}</h2>
        <p className="text-xs text-slate-500">{t('시간당 표준 임률 및 제조간접비 배부 기준을 설정합니다.')}</p>
      </div>

      <div className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
            {t('시간당 표준 임률 (원/시간)')}
          </label>
          <input
            type="number"
            min="0"
            step="100"
            value={laborRate}
            onChange={(e) => setLaborRate(Number(e.target.value))}
            className="mt-1 block w-full rounded-lg border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            required
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
            {t('시간당 간접비 표준 배부율 (원/시간)')}
          </label>
          <input
            type="number"
            min="0"
            step="100"
            value={overheadRate}
            onChange={(e) => setOverheadRate(Number(e.target.value))}
            className="mt-1 block w-full rounded-lg border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
            {t('제조간접비 대상 계정코드 (쉼표 구분)')}
          </label>
          <input
            type="text"
            value={accountsText}
            onChange={(e) => setAccountsText(e.target.value)}
            className="mt-1 block w-full rounded-lg border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
            placeholder="511, 512, 530"
            required
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">
            {t('제조간접비 배부 기준')}
          </label>
          <select
            value={allocationBase}
            onChange={(e) => setAllocationBase(e.target.value as any)}
            className="mt-1 block w-full rounded-lg border px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
          >
            <option value="LABOR_HOURS">{t('직접노무시간')}</option>
            <option value="LABOR_COST">{t('직접노무비')}</option>
            <option value="MACHINE_HOURS">{t('기계가동시간')}</option>
          </select>
        </div>
      </div>

      <div className="flex justify-end pt-2">
        <button
          type="submit"
          disabled={saving}
          className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          {saving ? t('저장 중...') : t('설정 저장')}
        </button>
      </div>
    </form>
  );
}
