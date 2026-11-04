'use client';

import React from 'react';
import { Truck, AlertTriangle, ShieldCheck, Lock } from 'lucide-react';
import { useParcelProvider } from '@/hooks/useParcelProvider';

export default function ParcelProviderCard() {
  const {
    form,
    isSuperAdmin,
    loading,
    saving,
    warnings,
    canSubmit,
    updateField,
    save,
  } = useParcelProvider();

  const isDisabled = !isSuperAdmin || saving || loading;

  return (
    <section className="bg-white/40 dark:bg-neutral-900/40 backdrop-blur-2xl p-6 rounded-3xl border border-white/60 dark:border-neutral-700/40 shadow-xl shadow-blue-900/5 dark:shadow-black/20 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Truck className="w-5 h-5 text-indigo-500" />
            <h2 className="text-lg font-bold text-neutral-900 dark:text-white">
              택배 배송조회 및 송장발행 설정
            </h2>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">
            국내 택배 배송조회(스윗트래커/택배API) 및 자동 송장 발행 API 연동
          </p>
        </div>

        {!isSuperAdmin && (
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-700 dark:text-amber-400 text-xs font-semibold">
            <Lock className="w-3.5 h-3.5" />
            최고관리자만 바꿀 수 있습니다
          </div>
        )}
      </div>

      {warnings.length > 0 && (
        <div className="space-y-2">
          {warnings.map((warn, idx) => (
            <div
              key={idx}
              className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-300 text-xs font-medium"
            >
              <AlertTriangle className="w-4 h-4 shrink-0 text-amber-500" />
              <span>{warn}</span>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <label className="text-xs font-bold text-neutral-700 dark:text-neutral-300">
            배송조회 업체
          </label>
          <select
            value={form.tracking_provider}
            onChange={(e) => updateField('tracking_provider', e.target.value as any)}
            disabled={isDisabled}
            className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white/60 dark:bg-neutral-800/60 text-xs text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <option value="taekbae">택배 API (기본)</option>
            <option value="sweettracker">스윗트래커</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-neutral-700 dark:text-neutral-300">
            송장발행 환경
          </label>
          <select
            value={form.parcel_mode}
            onChange={(e) => updateField('parcel_mode', e.target.value as any)}
            disabled={isDisabled}
            className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white/60 dark:bg-neutral-800/60 text-xs text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed"
          >
            <option value="test">테스트 환경 (test)</option>
            <option value="live">운영 환경 (live)</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-neutral-700 dark:text-neutral-300 flex items-center justify-between">
            <span>스윗트래커 API 키</span>
            <span className="text-[10px] text-neutral-400">
              {form.has_sweettracker_key ? '설정됨' : '없음'}
            </span>
          </label>
          <input
            type="password"
            value={form.sweettracker_api_key}
            onChange={(e) => updateField('sweettracker_api_key', e.target.value)}
            placeholder={
              form.has_sweettracker_key
                ? '설정됨 (비워두면 기존 키 유지)'
                : '없음 (키를 입력하세요)'
            }
            disabled={isDisabled}
            className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white/60 dark:bg-neutral-800/60 text-xs text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed"
          />
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-neutral-700 dark:text-neutral-300 flex items-center justify-between">
            <span>굿스플로 API 키</span>
            <span className="text-[10px] text-neutral-400">
              {form.has_goodsflow_key ? '설정됨' : '없음'}
            </span>
          </label>
          <input
            type="password"
            value={form.goodsflow_api_key}
            onChange={(e) => updateField('goodsflow_api_key', e.target.value)}
            placeholder={
              form.has_goodsflow_key
                ? '설정됨 (비워두면 기존 키 유지)'
                : '없음 (키를 입력하세요)'
            }
            disabled={isDisabled}
            className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white/60 dark:bg-neutral-800/60 text-xs text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed"
          />
        </div>

        <div className="space-y-1.5 md:col-span-2">
          <label className="text-xs font-bold text-neutral-700 dark:text-neutral-300 flex items-center justify-between">
            <span>우체국 서비스 키</span>
            <span className="text-[10px] text-neutral-400">
              {form.has_epost_key ? '설정됨' : '없음'}
            </span>
          </label>
          <input
            type="password"
            value={form.epost_service_key}
            onChange={(e) => updateField('epost_service_key', e.target.value)}
            placeholder={
              form.has_epost_key
                ? '설정됨 (비워두면 기존 키 유지)'
                : '없음 (키를 입력하세요)'
            }
            disabled={isDisabled}
            className="w-full px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-700 bg-white/60 dark:bg-neutral-800/60 text-xs text-neutral-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed"
          />
        </div>
      </div>

      <div className="flex justify-end pt-2">
        <button
          type="button"
          onClick={() => save()}
          disabled={!canSubmit || isDisabled}
          className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs shadow-lg shadow-indigo-600/20 transition-all disabled:opacity-50 disabled:cursor-not-allowed disabled:shadow-none"
        >
          <ShieldCheck className="w-4 h-4" />
          {saving ? '저장 중...' : '택배 설정 저장'}
        </button>
      </div>
    </section>
  );
}
