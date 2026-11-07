'use client';

import React from 'react';
import { ShieldCheck, CheckCircle2, XCircle } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';

interface QcJudgmentModalProps {
  selectedOrder: any;
  qcResult: 'PASS' | 'FAIL';
  sampleSize: string;
  failCount: string;
  notes: string;
  isSubmitting: boolean;
  setQcResult: (res: 'PASS' | 'FAIL') => void;
  setSampleSize: (size: string) => void;
  setFailCount: (count: string) => void;
  setNotes: (notes: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  t: (key: string) => string;
}

export function QcJudgmentModal({
  selectedOrder,
  qcResult,
  sampleSize,
  failCount,
  notes,
  isSubmitting,
  setQcResult,
  setSampleSize,
  setFailCount,
  setNotes,
  onClose,
  onSubmit,
  t
}: QcJudgmentModalProps) {
  if (!selectedOrder) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="bg-white dark:bg-neutral-900 border border-gray-200 dark:border-neutral-800 w-full max-w-md rounded-2xl p-6 shadow-xl space-y-4">
        <h3 className="font-extrabold text-base text-gray-900 dark:text-white flex items-center gap-2">
          <ShieldCheck className="w-5 h-5 text-emerald-600" />
          QC 품질 판정 입력 ({selectedOrder.bom_name})
        </h3>

        <form onSubmit={onSubmit} className="space-y-4">
          <div>
            <label htmlFor="qcjudgmentmodal-setqcresult-pass-classname-pass-setqcresult-fail-classname-fail-1" className="block text-xs font-bold text-gray-500 mb-1">{t('판정 결과')}</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setQcResult('PASS')}
                className={`py-2.5 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1.5 transition ${
                  qcResult === 'PASS' ? 'bg-emerald-600 text-white shadow-md' : 'bg-gray-100 dark:bg-neutral-800 text-gray-600'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" /> PASS (합격)
              </button>
              <button
                type="button"
                onClick={() => setQcResult('FAIL')}
                className={`py-2.5 rounded-xl font-extrabold text-xs flex items-center justify-center gap-1.5 transition ${
                  qcResult === 'FAIL' ? 'bg-rose-600 text-white shadow-md' : 'bg-gray-100 dark:bg-neutral-800 text-gray-600'
                }`}
              >
                <XCircle className="w-4 h-4" /> FAIL (불량격리)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="qcjudgmentmodal-setqcresult-pass-classname-pass-setqcresult-fail-classname-fail-1" className="block text-xs font-bold text-gray-500 mb-1">{t('샘플링 수량')}</label>
              <input id="qcjudgmentmodal-setqcresult-pass-classname-pass-setqcresult-fail-classname-fail-1"
                type="number"
                value={sampleSize}
                onChange={(e) => setSampleSize(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-neutral-800 bg-transparent text-xs font-bold"
                required
              />
            </div>
            <div>
              <label htmlFor="qcjudgmentmodal-input-2" className="block text-xs font-bold text-gray-500 mb-1">{t('불량 수량')}</label>
              <input id="qcjudgmentmodal-input-2"
                type="number"
                value={failCount}
                onChange={(e) => setFailCount(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-neutral-800 bg-transparent text-xs font-bold text-rose-600"
                required
              />
            </div>
          </div>

          <div>
            <label htmlFor="qcjudgmentmodal-textarea-3" className="block text-xs font-bold text-gray-500 mb-1">{t('검사 특이사항 / 사유')}</label>
            <textarea id="qcjudgmentmodal-textarea-3"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              placeholder={t('외관/치수 검사 특이사항을 기록하세요.')}
              className="w-full p-2.5 rounded-xl border border-gray-200 dark:border-neutral-800 bg-transparent text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-gray-100 dark:border-neutral-800">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-bold text-gray-600 border border-gray-200 dark:border-neutral-800 rounded-xl hover:bg-gray-100 transition disabled:opacity-50"
            >
              {t('취소')}
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !selectedOrder?.bom_id}
              className="px-4 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl shadow-sm transition disabled:opacity-50"
            >
              {isSubmitting ? t('등록 중...') : !selectedOrder?.bom_id ? t('선택하세요') : t('판정 등록')}
            </button>
          </div>
        </form>
      </div>
    </div>
    </ModalPortal>
  );
}
