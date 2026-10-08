'use client';

import React, { useState, useEffect } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { toKstYearMonth } from '@/lib/kst';
import { nextRunMonth, type FixedAssetItem } from './fixedAssetRegister.logic';
import type { SkippedDepreciationItem, DepreciationRunResult } from './useFixedAssets';

interface DepreciationRunPanelProps {
  isOpen: boolean;
  onClose: () => void;
  assets: FixedAssetItem[];
  onRun: (
    month: string,
    onProgress?: (info: { processed: number; remaining: number; skippedCount: number }) => void
  ) => Promise<DepreciationRunResult>;
  submitting: boolean;
}

export default function DepreciationRunPanel({
  isOpen,
  onClose,
  assets,
  onRun,
  submitting,
}: DepreciationRunPanelProps) {
  const { t } = useLanguage();
  const [selectedMonth, setSelectedMonth] = useState<string>('');
  const [progressInfo, setProgressInfo] = useState<{ processed: number; remaining: number; skippedCount: number } | null>(null);
  const [runResult, setRunResult] = useState<{ processed: number; skipped: SkippedDepreciationItem[] } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      const nowYm = toKstYearMonth();
      const suggested = nextRunMonth(assets, nowYm) || nowYm;
      setSelectedMonth(suggested);
      setProgressInfo(null);
      setRunResult(null);
      setErrorMessage(null);
    }
  }, [isOpen, assets]);

  if (!isOpen) return null;

  const handleExecute = async () => {
    if (!selectedMonth || submitting) return;
    setErrorMessage(null);
    setRunResult(null);

    const res = await onRun(selectedMonth, (info) => {
      setProgressInfo(info);
    });

    if (res.success) {
      setRunResult({ processed: res.totalProcessed, skipped: res.skipped });
    } else {
      setErrorMessage(res.error || t('감가상각 실행 실패'));
    }
  };

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-md rounded-lg bg-white p-6 shadow-xl dark:bg-gray-800">
          <div className="mb-4 flex items-center justify-between border-b pb-3">
            <h3 className="text-lg font-semibold text-gray-900 dark:text-white">{t('월 감가상각 실행')}</h3>
            <button type="button" onClick={onClose} disabled={submitting} className="text-gray-400 hover:text-gray-600">✕</button>
          </div>

          {errorMessage && <div className="mb-4 rounded bg-red-50 p-3 text-sm text-red-600">{errorMessage}</div>}

          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 dark:text-gray-300">{t('상각 대상월')}</label>
              <input type="month" value={selectedMonth} onChange={(e) => setSelectedMonth(e.target.value)}
                disabled={submitting} className="mt-1 block w-full rounded border px-3 py-2 text-sm" />
              <p className="mt-1 text-xs text-gray-500">{t('해당 월까지 상각되지 않은 모든 활성 자산의 상각 전표를 생성합니다.')}</p>
            </div>

            {submitting && progressInfo && (
              <div className="rounded bg-blue-50 p-3 text-sm text-blue-700">
                <p className="font-medium">{t('상각 전표 처리 중...')}</p>
                <p className="mt-1 text-xs">{t('처리 완료:')} {progressInfo.processed}{t('건')} / {t('남은 건수:')} {progressInfo.remaining}{t('건')}</p>
              </div>
            )}

            {runResult && (
              <div className="space-y-2">
                <div className="rounded bg-green-50 p-3 text-sm text-green-700">
                  <p className="font-medium">{t('감가상각 처리가 완료되었습니다.')}</p>
                  <p className="mt-1 text-xs">{t('총 상각 전표 생성:')} {runResult.processed}{t('건')}</p>
                </div>
                {runResult.skipped.length > 0 && (
                  <div className="rounded border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                    <p className="font-semibold">{t('건너뛴 자산 목록')}:</p>
                    <ul className="mt-1 list-disc pl-4 space-y-1">
                      {runResult.skipped.map((s, idx) => (
                        <li key={idx}>
                          {s.asset} ({s.month}): {s.reason === 'MONTH_LOCKED' ? t('회계 마감월') : s.reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 border-t pt-4">
              <button type="button" onClick={onClose} disabled={submitting}
                className="rounded border px-4 py-2 text-sm text-gray-700 hover:bg-gray-50">{t('닫기')}</button>
              <button type="button" onClick={handleExecute} disabled={submitting || !selectedMonth}
                className="rounded bg-indigo-600 px-4 py-2 text-sm text-white hover:bg-indigo-700 disabled:opacity-50">
                {submitting ? t('실행 중...') : t('상각 실행')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
