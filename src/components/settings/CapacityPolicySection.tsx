'use client';

import React, { useEffect, useState, useRef } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { v2Fetch } from '@/lib/v2/client';
import { toast } from 'sonner';
import type { CapacityPolicy } from '@/lib/inventory/capacityPolicy';

export default function CapacityPolicySection() {
  const { t } = useLanguage();
  const { appUser } = useAuth();
  const companyCode = appUser?.company_code;
  const idempotencyKeyRef = useRef<string>(crypto.randomUUID());

  const [policy, setPolicy] = useState<CapacityPolicy>('WARN');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    if (!companyCode) {
      setLoading(false);
      return;
    }
    (async () => {
      try {
        const data = await v2Fetch<{
          settings: Array<{ setting_key: string; value: any }>;
        }>('/api/v2/operations/settings', {
          companyId: companyCode,
        });
        if (active && data?.settings) {
          const setting = data.settings.find(
            (s) => s.setting_key === 'capacity_policy'
          );
          if (setting?.value) {
            const val = setting.value as { policy?: CapacityPolicy };
            if (val.policy) setPolicy(val.policy);
          }
        }
      } catch (err) {
        console.error('[CapacityPolicySection] Failed to load policy', err);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [companyCode]);

  const handleSave = async () => {
    if (!companyCode) return;
    try {
      setSaving(true);
      await v2Fetch('/api/v2/operations/settings', {
        method: 'POST',
        companyId: companyCode,
        headers: {
          'Idempotency-Key': idempotencyKeyRef.current,
        },
        body: JSON.stringify({
          setting_key: 'capacity_policy',
          value: { policy },
        }),
      });
      idempotencyKeyRef.current = crypto.randomUUID();
      toast.success(t('저장되었습니다.') || '저장되었습니다.');
    } catch (err: any) {
      toast.error(err?.message || t('설정 저장 실패') || '설정 저장 실패');
    } finally {
      setSaving(false);
    }
  };

  const options: Array<{ value: CapacityPolicy; label: string; desc: string }> = [
    {
      value: 'WARN',
      label: t('settings.capacity.warn') || '경고만(기본)',
      desc:
        t('입고 시 창고 용량을 초과해도 경고 메시지만 표시하고 입고를 허용합니다.') ||
        '입고 시 창고 용량을 초과해도 경고 메시지만 표시하고 입고를 허용합니다.',
    },
    {
      value: 'BLOCK',
      label: t('settings.capacity.block') || '입고 차단',
      desc:
        t('입고 시 창고 용량을 초과하면 입고 처리를 원천 차단(409)합니다.') ||
        '입고 시 창고 용량을 초과하면 입고 처리를 원천 차단(409)합니다.',
    },
  ];

  return (
    <div className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-zinc-800 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-zinc-100 dark:border-zinc-700/60">
        <div>
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {t('settings.capacity.title') || '창고 용량 초과 시'}
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            {t('창고별 최대 파렛트 용량 초과 시 입고 허용 정책을 설정합니다.') ||
              '창고별 최대 파렛트 용량 초과 시 입고 허용 정책을 설정합니다.'}
          </p>
        </div>
        <button
          onClick={handleSave}
          disabled={loading || saving}
          className="self-start sm:self-auto px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors"
        >
          {saving ? t('저장 중...') || '저장 중...' : t('저장') || '저장'}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {options.map((opt) => (
          <label
            key={opt.value}
            className={`flex flex-col p-3 rounded-lg border cursor-pointer transition-all ${
              policy === opt.value
                ? 'border-blue-500 bg-blue-50/40 dark:bg-blue-900/20'
                : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-300'
            }`}
          >
            <div className="flex items-center gap-2">
              <input
                type="radio"
                name="capacity_policy"
                value={opt.value}
                checked={policy === opt.value}
                onChange={() => setPolicy(opt.value)}
                className="text-blue-600 focus:ring-blue-500"
              />
              <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100">
                {opt.label}
              </span>
            </div>
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 pl-5">{opt.desc}</p>
          </label>
        ))}
      </div>
    </div>
  );
}
