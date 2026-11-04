'use client';

import { useState } from 'react';
import {
  USAGE_FEATURE_KEYS,
  USAGE_PRICING_LIMITS,
  UsageFeatureKey,
} from '@/lib/usage/usagePricingLimits';
import {
  detectDirtyFeatures,
  handleToggleCharging,
  CONFIRMATION_MESSAGE,
} from './usagePricingForm.logic';
import { AlertCircle, CheckCircle2, ShieldAlert, Save } from 'lucide-react';

interface Props {
  pricing: Record<UsageFeatureKey, any>;
  originalPricing: Record<UsageFeatureKey, any>;
  isSuperAdmin: boolean;
  saving: boolean;
  onUpdateField: (feature: UsageFeatureKey, field: string, value: any) => void;
  onSave: () => void;
}

export function UsagePricingForm({
  pricing,
  originalPricing,
  isSuperAdmin,
  saving,
  onUpdateField,
  onSave,
}: Props) {
  const [pendingConfirm, setPendingConfirm] = useState<UsageFeatureKey | null>(null);
  const dirtyFeatures = detectDirtyFeatures(originalPricing, pricing);

  const onToggleClick = (feature: UsageFeatureKey) => {
    if (!isSuperAdmin) return;
    const currentEnabled = pricing[feature]?.charging_enabled === true;
    const action = handleToggleCharging(currentEnabled, pendingConfirm === feature);

    if (action.needsConfirmation) {
      setPendingConfirm(feature);
    } else {
      setPendingConfirm(null);
      onUpdateField(feature, 'charging_enabled', action.nextEnabled);
    }
  };

  return (
    <div className="space-y-6">
      {!isSuperAdmin && (
        <div className="flex items-center gap-3 p-4 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl text-amber-800 dark:text-amber-200 text-sm">
          <ShieldAlert className="w-5 h-5 shrink-0" />
          <span>일반 관리자는 읽기 전용입니다. 요금 및 과금 활성화 변경은 최고관리자만 가능합니다.</span>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {USAGE_FEATURE_KEYS.map((key) => {
          const spec = USAGE_PRICING_LIMITS[key];
          const featData = pricing[key] || {};
          const isEnabled = featData.charging_enabled === true;
          const isPending = pendingConfirm === key;

          return (
            <div key={key} className="p-5 bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 rounded-2xl shadow-sm space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-bold text-neutral-900 dark:text-neutral-100">{spec.label}</h3>
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-neutral-800 text-neutral-500 font-mono">{spec.model}</span>
                  </div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">단위: {spec.unit}</p>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <button
                    type="button"
                    disabled={!isSuperAdmin}
                    onClick={() => onToggleClick(key)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors ${
                      isEnabled
                        ? 'bg-blue-600 text-white hover:bg-blue-700'
                        : 'bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200'
                    } disabled:opacity-50 disabled:cursor-not-allowed`}
                  >
                    {isEnabled ? '과금 켜짐' : '과금 꺼짐'}
                  </button>
                </div>
              </div>

              {isPending && (
                <div className="p-3 bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 rounded-xl space-y-2">
                  <p className="text-xs font-medium text-blue-900 dark:text-blue-200 flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 text-blue-600" />
                    {CONFIRMATION_MESSAGE}
                  </p>
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setPendingConfirm(null)} className="px-2.5 py-1 text-xs text-neutral-600 dark:text-neutral-300 hover:bg-neutral-200/50 rounded">
                      취소
                    </button>
                    <button type="button" onClick={() => onToggleClick(key)} className="px-2.5 py-1 text-xs bg-blue-600 text-white rounded font-medium hover:bg-blue-700">
                      확인 후 켜기
                    </button>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-neutral-100 dark:border-neutral-800">
                {Object.entries(spec.fields).map(([fieldName, limit]) => {
                  const val = featData[fieldName];
                  const displayVal = val === null || val === undefined ? '' : val;
                  return (
                    <div key={fieldName} className="space-y-1">
                      <label className="text-[11px] font-medium text-neutral-600 dark:text-neutral-400 block truncate" title={fieldName}>
                        {fieldName === 'included_per_month' ? '월 무료 포함량' : fieldName === 'coins_per_extra' ? '초과 코인 단가' : fieldName}
                      </label>
                      <input
                        type="number"
                        disabled={!isSuperAdmin}
                        value={displayVal}
                        placeholder={spec.defaults[fieldName] === null ? '값 없음' : String(spec.defaults[fieldName])}
                        min={limit.min}
                        max={limit.max}
                        onChange={(e) => onUpdateField(key, fieldName, e.target.value === '' ? null : Number(e.target.value))}
                        className="w-full px-3 py-1.5 text-xs bg-neutral-50 dark:bg-neutral-800/50 border border-neutral-200 dark:border-neutral-700 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50 disabled:cursor-not-allowed"
                      />
                      <span className="text-[10px] text-neutral-400 block">{limit.min} ~ {new Intl.NumberFormat('ko-KR').format(limit.max)}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between p-4 bg-neutral-50 dark:bg-neutral-900/60 border border-neutral-200 dark:border-neutral-800 rounded-2xl">
        <div className="text-xs text-neutral-500 flex items-center gap-2">
          {dirtyFeatures.length > 0 ? (
            <span className="text-blue-600 font-semibold">{dirtyFeatures.length}개 기능 수정됨</span>
          ) : (
            <span className="flex items-center gap-1 text-emerald-600"><CheckCircle2 className="w-3.5 h-3.5" /> 모든 설정 최신 상태</span>
          )}
        </div>
        <button
          type="button"
          disabled={!isSuperAdmin || dirtyFeatures.length === 0 || saving}
          onClick={onSave}
          className="flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl transition-all disabled:opacity-40 disabled:cursor-not-allowed shadow-sm"
        >
          <Save className="w-4 h-4" />
          {saving ? '저장 중...' : '요금 설정 저장'}
        </button>
      </div>
    </div>
  );
}
