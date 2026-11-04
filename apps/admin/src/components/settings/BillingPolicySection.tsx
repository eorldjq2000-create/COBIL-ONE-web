"use client";

import React, { useState, useEffect } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { DEFAULT_BILLING_POLICY, BillingPolicy, validateBillingPolicy } from '@/lib/billing/billingPolicy';

interface BillingPolicySectionProps {
  appUser?: any;
}

export default function BillingPolicySection({ appUser }: BillingPolicySectionProps) {
  const [policy, setPolicy] = useState<BillingPolicy>(DEFAULT_BILLING_POLICY);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [slaInput, setSlaInput] = useState('');

  useEffect(() => {
    fetch('/api/admin/billing-policy')
      .then((r) => r.json())
      .then((data) => {
        if (data.policy) setPolicy(data.policy);
        setSlaInput(JSON.stringify(data.policy?.sla_tiers ?? DEFAULT_BILLING_POLICY.sla_tiers, null, 2));
      })
      .catch(() => setError('정책을 불러오지 못했습니다.'))
      .finally(() => setIsLoading(false));
  }, []);

  const handleSave = async () => {
    setError(null);
    setSuccess(false);

    let parsedTiers;
    try {
      parsedTiers = JSON.parse(slaInput);
    } catch {
      setError('SLA 단계표 JSON 형식이 올바르지 않습니다.');
      return;
    }

    const payload: BillingPolicy = { ...policy, sla_tiers: parsedTiers };
    const validation = validateBillingPolicy(payload);
    if (!validation.valid) {
      setError(validation.errors.join(' '));
      return;
    }

    setIsSaving(true);
    try {
      const res = await fetch('/api/admin/billing-policy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || '저장 실패');
      } else {
        setPolicy(data.policy);
        setSuccess(true);
        setTimeout(() => setSuccess(false), 3000);
      }
    } catch {
      setError('네트워크 오류');
    } finally {
      setIsSaving(false);
    }
  };

  if (isLoading) {
    return <div className="animate-pulse text-sm text-neutral-500">결제 정책 불러오는 중...</div>;
  }

  return (
    <section className="bg-white dark:bg-neutral-900 rounded-2xl border border-neutral-200 dark:border-neutral-800 p-6 space-y-6">
      <div className="flex items-center gap-3">
        <RefreshCw className="w-5 h-5 text-blue-500" />
        <div>
          <h2 className="text-lg font-bold text-neutral-900 dark:text-white">결제 정책 설정</h2>
          <p className="text-xs text-neutral-500 mt-0.5">자동결제 주기·재시도·장애 보상 기준값 (최고관리자 전용)</p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="space-y-1">
          <label className="text-xs font-bold text-neutral-600 dark:text-neutral-400">
            자동결제 선제 일수 (0~3일)
          </label>
          <input
            type="number"
            min={0}
            max={3}
            value={policy.renewal_lead_days}
            onChange={(e) => setPolicy((p) => ({ ...p, renewal_lead_days: parseInt(e.target.value, 10) || 0 }))}
            className="w-full p-2 text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black font-mono"
          />
        </div>

        <div className="space-y-1">
          <label className="text-xs font-bold text-neutral-600 dark:text-neutral-400">
            최대 재시도 횟수 (1~5회)
          </label>
          <input
            type="number"
            min={1}
            max={5}
            value={policy.renewal_max_attempts}
            onChange={(e) => setPolicy((p) => ({ ...p, renewal_max_attempts: parseInt(e.target.value, 10) || 1 }))}
            className="w-full p-2 text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black font-mono"
          />
        </div>

        <div className="space-y-1">
          <label className="text-xs font-bold text-neutral-600 dark:text-neutral-400">
            사전 안내 일수 (3~14일)
          </label>
          <input
            type="number"
            min={3}
            max={14}
            value={policy.pre_notice_days}
            onChange={(e) => setPolicy((p) => ({ ...p, pre_notice_days: parseInt(e.target.value, 10) || 7 }))}
            className="w-full p-2 text-sm border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black font-mono"
          />
        </div>
      </div>

      <div className="space-y-1">
        <label className="text-xs font-bold text-neutral-600 dark:text-neutral-400">
          장애 무상기간 단계표 (JSON — hours↑, days↑ 오름차순)
        </label>
        <textarea
          value={slaInput}
          onChange={(e) => setSlaInput(e.target.value)}
          rows={6}
          className="w-full p-3 text-xs font-mono border border-neutral-300 dark:border-neutral-700 rounded-lg bg-white dark:bg-black"
          spellCheck={false}
        />
        <p className="text-xs text-neutral-400">예: [{'{'}hours:3,days:1{'}'},{'{'}hours:12,days:3{'}'},{'{'}hours:24,days:7{'}'}]</p>
      </div>

      {error && (
        <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 dark:bg-red-950/30 p-3 rounded-lg">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {success && (
        <div className="text-sm text-green-600 bg-green-50 dark:bg-green-950/30 p-3 rounded-lg">
          결제 정책이 저장되었습니다.
        </div>
      )}

      <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 flex justify-end">
        <button
          onClick={handleSave}
          disabled={isSaving}
          className="px-6 py-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-lg transition-colors text-sm disabled:opacity-50"
        >
          {isSaving ? '저장 중...' : '결제 정책 저장'}
        </button>
      </div>
    </section>
  );
}
