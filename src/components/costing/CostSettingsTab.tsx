'use client';

import React, { useState } from 'react';
import { toast } from 'sonner';
import { useLanguage } from '@/contexts/LanguageContext';

export function CostSettingsTab() {
  const { t } = useLanguage();

  const [laborRate, setLaborRate] = useState<number>(25000);
  const [overheadRate, setOverheadRate] = useState<number>(5000);
  const [accountsText, setAccountsText] = useState<string>('511, 512');
  const [allocationBase, setAllocationBase] = useState<'LABOR_HOURS' | 'LABOR_COST' | 'MACHINE_HOURS'>('LABOR_HOURS');

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    // v2 자원 정의에 cost_settings 엔드포인트 부재 - 자원 보강 필요
    toast.info(t('원가 기준 설정 저장은 v2 자원 보강 후 지원될 예정입니다. (준비 중)'));
  };

  return (
    <form onSubmit={handleSave} className="max-w-2xl space-y-6 rounded-xl border bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div>
        <h2 className="text-lg font-semibold text-slate-900 dark:text-white">{t('원가 기준 설정')}</h2>
        <p className="text-xs text-slate-500">{t('시간당 표준 임률 및 제조간접비 배부 기준을 설정합니다.')}</p>
      </div>

      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
        ℹ️ {t('원가 기준 설정 v2 자원 지원 준비 중입니다.')}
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
          className="rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-indigo-500"
        >
          {t('설정 저장')}
        </button>
      </div>
    </form>
  );
}
