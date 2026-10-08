'use client';

import React, { useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { toKstDateString } from '@/lib/kst';
import { validateForm } from './fixedAssetRegister.logic';
import type { CreateFixedAssetInput } from '@/lib/finance/fixedAssets/fixedAsset.schema';

interface FixedAssetFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (data: CreateFixedAssetInput) => Promise<{ success: boolean; error?: string }>;
  submitting: boolean;
}

export default function FixedAssetFormModal({
  isOpen,
  onClose,
  onSubmit,
  submitting,
}: FixedAssetFormModalProps) {
  const { t } = useLanguage();
  const [form, setForm] = useState({
    name: '',
    category: '',
    acquired_at: toKstDateString(),
    dep_start_month: '',
    cost: '',
    residual_value: '0',
    useful_life_years: '5',
    method: 'STRAIGHT_LINE' as 'STRAIGHT_LINE' | 'DECLINING_BALANCE',
    opening_accumulated: '0',
    memo: '',
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);

    const payload = {
      name: form.name.trim(),
      category: form.category.trim() || undefined,
      acquired_at: form.acquired_at.trim(),
      dep_start_month: form.dep_start_month.trim() || undefined,
      cost: Number(form.cost),
      residual_value: Number(form.residual_value || 0),
      useful_life_years: Number(form.useful_life_years),
      method: form.method,
      opening_accumulated: Number(form.opening_accumulated || 0),
      memo: form.memo.trim() || null,
    };

    const validation = validateForm(payload);
    if (!validation.success || !validation.data) {
      setErrors(validation.errors);
      return;
    }
    setErrors({});

    const res = await onSubmit(validation.data);
    if (res.success) {
      onClose();
    } else {
      setServerError(res.error || t('자산 등록에 실패했습니다.'));
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-lg bg-white p-6 shadow-xl dark:bg-gray-800">
          <div className="mb-4 flex items-center justify-between border-b pb-3">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">{t('고정자산 등록')}</h3>
            <button type="button" onClick={onClose} className="text-gray-400 hover:text-gray-600">✕</button>
          </div>

          {serverError && <div className="mb-4 rounded bg-red-50 p-3 text-sm text-red-600">{serverError}</div>}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('자산명')}</label>
              <input type="text" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="mt-1 block w-full rounded border px-3 py-2 text-sm" placeholder={t('예: 생산설비 1호기')} required />
              {errors.name && <p className="mt-1 text-xs text-red-500">{errors.name}</p>}
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('카테고리')}</label>
                <input type="text" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}
                  className="mt-1 block w-full rounded border px-3 py-2 text-sm" placeholder={t('기계장치, 비품 등')} />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('취득일자')}</label>
                <input type="date" value={form.acquired_at} onChange={(e) => setForm({ ...form, acquired_at: e.target.value })}
                  className="mt-1 block w-full rounded border px-3 py-2 text-sm" required />
                {errors.acquired_at && <p className="mt-1 text-xs text-red-500">{errors.acquired_at}</p>}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('취득원가')}</label>
                <input type="number" min="1" value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })}
                  className="mt-1 block w-full rounded border px-3 py-2 text-sm" required />
                {errors.cost && <p className="mt-1 text-xs text-red-500">{errors.cost}</p>}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('잔존가액')}</label>
                <input type="number" min="0" value={form.residual_value} onChange={(e) => setForm({ ...form, residual_value: e.target.value })}
                  className="mt-1 block w-full rounded border px-3 py-2 text-sm" />
                {errors.residual_value && <p className="mt-1 text-xs text-red-500">{errors.residual_value}</p>}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('내용연수(년)')}</label>
                <input type="number" min="1" max="50" value={form.useful_life_years} onChange={(e) => setForm({ ...form, useful_life_years: e.target.value })}
                  className="mt-1 block w-full rounded border px-3 py-2 text-sm" required />
                {errors.useful_life_years && <p className="mt-1 text-xs text-red-500">{errors.useful_life_years}</p>}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('상각방법')}</label>
                <select value={form.method} onChange={(e) => setForm({ ...form, method: e.target.value as any })}
                  className="mt-1 block w-full rounded border px-3 py-2 text-sm">
                  <option value="STRAIGHT_LINE">{t('정액법')}</option>
                  <option value="DECLINING_BALANCE">{t('정률법')}</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('상각 시작월 (선택)')}</label>
                <input type="month" value={form.dep_start_month} onChange={(e) => setForm({ ...form, dep_start_month: e.target.value })}
                  className="mt-1 block w-full rounded border px-3 py-2 text-sm" placeholder="YYYY-MM" />
                {errors.dep_start_month && <p className="mt-1 text-xs text-red-500">{errors.dep_start_month}</p>}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('기초 상각누계액')}</label>
                <input type="number" min="0" value={form.opening_accumulated} onChange={(e) => setForm({ ...form, opening_accumulated: e.target.value })}
                  className="mt-1 block w-full rounded border px-3 py-2 text-sm" />
                {errors.opening_accumulated && <p className="mt-1 text-xs text-red-500">{errors.opening_accumulated}</p>}
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('비고 / 메모')}</label>
              <textarea value={form.memo} onChange={(e) => setForm({ ...form, memo: e.target.value })}
                rows={2} className="mt-1 block w-full rounded border px-3 py-2 text-sm" />
            </div>

            <div className="flex justify-end gap-2 border-t pt-4">
              <button type="button" onClick={onClose} disabled={submitting}
                className="rounded border px-4 py-2 text-sm text-gray-700 hover:bg-gray-50">{t('취소')}</button>
              <button type="submit" disabled={submitting}
                className="rounded bg-blue-600 px-4 py-2 text-sm text-white hover:bg-blue-700 disabled:opacity-50">
                {submitting ? t('저장 중...') : t('등록')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
