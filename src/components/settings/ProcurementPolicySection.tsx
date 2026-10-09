'use client';

import React, { useEffect, useState } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { apiFetch } from '@/lib/apiClient';
import toast from 'react-hot-toast';
import type { SqmPoPolicy } from '@/lib/scm/procurementPolicy';

export default function ProcurementPolicySection() {
  const { t } = useLanguage();
  const [policy, setPolicy] = useState<SqmPoPolicy>('APPROVAL');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiFetch('/api/scm/settings/procurement');
        if (res.ok) {
          const data = await res.json();
          if (active && data?.policy) {
            setPolicy(data.policy);
          }
        }
      } catch (err) {
        console.error('Failed to load procurement policy', err);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleSave = async () => {
    try {
      setSaving(true);
      const res = await apiFetch('/api/scm/settings/procurement', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ policy }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error || (t('설정 저장 실패') || '설정 저장 실패'));
      }
      toast.success(t('저장되었습니다.') || '저장되었습니다.');
    } catch (err: any) {
      toast.error(err?.message || (t('설정 저장 실패') || '설정 저장 실패'));
    } finally {
      setSaving(false);
    }
  };

  const options: Array<{ value: SqmPoPolicy; label: string; desc: string }> = [
    {
      value: 'WARN',
      label: t('settings.procurement.warn') || '경고만',
      desc: t('발주서에 품질 경고 배지만 표시하고 지점 승인을 허용합니다.') || '발주서에 품질 경고 배지만 표시하고 지점 승인을 허용합니다.',
    },
    {
      value: 'APPROVAL',
      label: t('settings.procurement.approval') || '본사 승인 필요(기본)',
      desc: t('품질 경고 발주는 본사(이사 이상)의 결재가 필수로 요구됩니다.') || '품질 경고 발주는 본사(이사 이상)의 결재가 필수로 요구됩니다.',
    },
    {
      value: 'BLOCK',
      label: t('settings.procurement.block') || '발주 차단',
      desc: t('품질 점수 미달 공급사는 신규 발주 생성을 원천 차단합니다.') || '품질 점수 미달 공급사는 신규 발주 생성을 원천 차단합니다.',
    },
  ];

  return (
    <div className="p-5 rounded-xl border border-zinc-200 dark:border-zinc-700/80 bg-white dark:bg-zinc-800 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-zinc-100 dark:border-zinc-700/60">
        <div>
          <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            {t('settings.procurement.title') || '불량 공급사 발주 정책'}
          </h3>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            {t('수입검사 합격률 기반 SQM 품질 경고 공급사의 발주 승인 기준을 설정합니다.') || '수입검사 합격률 기반 SQM 품질 경고 공급사의 발주 승인 기준을 설정합니다.'}
          </p>
        </div>
        <button
          onClick={handleSave}
          disabled={loading || saving}
          className="self-start sm:self-auto px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-semibold rounded-lg transition-colors"
        >
          {saving ? (t('저장 중...') || '저장 중...') : (t('저장') || '저장')}
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {options.map((opt) => (
          <label
            key={opt.value}
            className={`flex flex-col p-3 rounded-lg border cursor-pointer transition-all ${
              policy === opt.value
                ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/20 text-blue-900 dark:text-blue-100'
                : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600 text-zinc-800 dark:text-zinc-200'
            }`}
          >
            <div className="flex items-center gap-2 font-medium text-xs">
              <input
                type="radio"
                name="sqm_po_policy"
                value={opt.value}
                checked={policy === opt.value}
                onChange={() => setPolicy(opt.value)}
                disabled={loading || saving}
                className="text-blue-600 focus:ring-blue-500"
              />
              <span>{opt.label}</span>
            </div>
            <span className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 pl-5">
              {opt.desc}
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}
