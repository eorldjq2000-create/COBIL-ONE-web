'use client';

import React, { useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { toKstDateString } from '@/lib/kst';
import type { FixedAssetItem } from './fixedAssetRegister.logic';

interface DisposeModalProps {
  isOpen: boolean;
  onClose: () => void;
  asset: FixedAssetItem | null;
  onDispose: (id: string, payload: { date: string; proceeds: number; memo?: string | null }) => Promise<{ success: boolean; error?: string }>;
  submitting: boolean;
}

export default function DisposeModal({
  isOpen,
  onClose,
  asset,
  onDispose,
  submitting,
}: DisposeModalProps) {
  const { t } = useLanguage();
  const fmt = (n: number) => new Intl.NumberFormat('ko-KR').format(n);
  const [date, setDate] = useState<string>(toKstDateString());
  const [proceeds, setProceeds] = useState<string>('0');
  const [memo, setMemo] = useState<string>('');
  const [serverError, setServerError] = useState<string | null>(null);

  if (!isOpen || !asset) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setServerError(null);

    const proceedsNum = Number(proceeds);
    if (isNaN(proceedsNum) || proceedsNum < 0) {
      setServerError(t('처분대금은 0 이상의 정수여야 합니다.'));
      return;
    }

    const res = await onDispose(asset.id, {
      date: date.trim(),
      proceeds: proceedsNum,
      memo: memo.trim() || null,
    });

    if (res.success) {
      onClose();
    } else {
      setServerError(res.error || t('자산 처분에 실패했습니다.'));
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl dark:bg-gray-800">
          <div className="mb-4 flex items-center justify-between border-b pb-3">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">{t('고정자산 처분')}</h3>
            <button type="button" onClick={onClose} disabled={submitting} className="text-gray-400 hover:text-gray-600">✕</button>
          </div>

          {serverError && <div className="mb-4 rounded bg-red-50 p-3 text-sm text-red-600">{serverError}</div>}

          <div className="mb-4 rounded bg-gray-50 p-3 text-sm space-y-1 dark:bg-gray-700">
            <p><span className="text-gray-500 dark:text-gray-400">{t('자산번호')}:</span> <span className="font-semibold text-gray-900 dark:text-white">{asset.asset_no || '-'}</span></p>
            <p><span className="text-gray-500 dark:text-gray-400">{t('자산명')}:</span> <span className="font-semibold text-gray-900 dark:text-white">{asset.name}</span></p>
            <p><span className="text-gray-500 dark:text-gray-400">{t('현재 장부가액')}:</span> <span className="font-semibold text-gray-900 dark:text-white">{fmt(asset.book_value || 0)} {t('원')}</span></p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('처분일자')}</label>
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)}
                disabled={submitting} className="mt-1 block w-full rounded border px-3 py-2 text-sm" required />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('처분대금')}</label>
              <input type="number" min="0" value={proceeds} onChange={(e) => setProceeds(e.target.value)}
                disabled={submitting} className="mt-1 block w-full rounded border px-3 py-2 text-sm" required />
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('처분 사유 / 메모')}</label>
              <textarea value={memo} onChange={(e) => setMemo(e.target.value)} disabled={submitting}
                rows={2} className="mt-1 block w-full rounded border px-3 py-2 text-sm" placeholder={t('폐기, 매각 등 사유')} />
            </div>

            <div className="flex justify-end gap-2 border-t pt-4">
              <button type="button" onClick={onClose} disabled={submitting}
                className="rounded border px-4 py-2 text-sm text-gray-700 hover:bg-gray-50">{t('취소')}</button>
              <button type="submit" disabled={submitting}
                className="rounded bg-rose-600 px-4 py-2 text-sm text-white hover:bg-rose-700 disabled:opacity-50">
                {submitting ? t('처리 중...') : t('처분 완료')}
              </button>
            </div>
          </form>
        </div>
      </div>
    </ModalPortal>
  );
}
