'use client';

import React, { useState } from 'react';
import { X, Truck, Check, Ban, AlertCircle, RotateCcw, Send } from 'lucide-react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { v2Mutate } from '@/lib/v2/client';
import { SampleRequest } from '@/lib/sales/samples/types';
import SampleStatusBadge from './SampleStatusBadge';
import SampleHistoryTimeline from './SampleHistoryTimeline';

interface SampleDetailModalProps {
  sample: SampleRequest | null;
  isOpen: boolean;
  onClose: () => void;
  onStatusChanged: () => void;
}

export default function SampleDetailModal({ sample, isOpen, onClose, onStatusChanged }: SampleDetailModalProps) {
  const { t } = useLanguage();
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen || !sample) return null;

  const handleAction = async (toStatus: 'REQUESTED' | 'SHIPPED' | 'RETURNED' | 'CLOSED', result?: 'ACCEPTED' | 'REJECTED') => {
    setIsProcessing(true);
    setErrorMsg('');
    try {
      const path = `/api/v2/r/sample-requests/${sample.id}`;
      const row = await v2Mutate<{ row_version?: number | string }>(`${path}/transition`, { method: 'POST', body: JSON.stringify({ from: sample.status, to: toStatus }) });
      if (result) await v2Mutate(path, { method: 'PATCH', body: JSON.stringify({ memo: `Result: ${result}`, row_version: row.row_version }) });
      onStatusChanged();
      onClose();
    } catch {
      setErrorMsg(t('요청을 처리하지 못했습니다. 잠시 후 다시 시도하세요'));
    } finally {
      setIsProcessing(false);
    }
  };

  const formatNum = (n: number) => new Intl.NumberFormat('ko-KR').format(n);

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm overflow-y-auto">
        <div className="bg-white dark:bg-neutral-900 rounded-xl shadow-xl border border-neutral-200 dark:border-neutral-800 w-full max-w-2xl max-h-[90vh] flex flex-col">
          {/* Header */}
          <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex justify-between items-center">
            <div className="flex items-center gap-3">
              <h3 className="text-base font-bold text-neutral-900 dark:text-neutral-100">{sample.sample_no}</h3>
              <SampleStatusBadge status={sample.status} result={sample.result} />
            </div>
            <button onClick={onClose} className="text-neutral-400 hover:text-neutral-600 dark:hover:text-neutral-200">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="p-5 overflow-y-auto space-y-4 text-xs flex-1">
            {errorMsg && (
              <div className="p-3 text-rose-700 bg-rose-50 border border-rose-200 rounded-lg dark:bg-rose-950/50 dark:text-rose-400 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            )}

            {/* Opportunity Sync Notification */}
            {sample.result === 'ACCEPTED' && sample.opportunity_name && (
              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-lg text-emerald-800 dark:text-emerald-300">
                <p className="font-semibold">{t('영업 기회')}: {sample.opportunity_name}</p>
              </div>
            )}

            {/* Info Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-neutral-50 dark:bg-neutral-800/50 p-3 rounded-lg border border-neutral-200 dark:border-neutral-800">
              <div>
                <span className="text-neutral-400 block">{t('고객사')}</span>
                <span className="font-medium text-neutral-800 dark:text-neutral-200">{sample.client_name}</span>
              </div>
              <div>
                <span className="text-neutral-400 block">{t('영업 기회')}</span>
                <span className="font-medium text-neutral-800 dark:text-neutral-200">{sample.opportunity_name || '-'}</span>
              </div>
              <div>
                <span className="text-neutral-400 block">{t('일자')}</span>
                <span className="font-medium text-neutral-800 dark:text-neutral-200">{sample.request_date || '-'}</span>
              </div>
              <div>
                <span className="text-neutral-400 block">{t('마감일')}</span>
                <span className="font-medium text-neutral-800 dark:text-neutral-200">{sample.due_date || '-'}</span>
              </div>
            </div>

            {/* Items Table */}
            <div>
              <h4 className="font-semibold text-neutral-700 dark:text-neutral-300 mb-2">{t('품목')}</h4>
              <div className="border border-neutral-200 dark:border-neutral-800 rounded-lg overflow-hidden">
                <table className="w-full text-left">
                  <thead className="bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400">
                    <tr>
                      <th className="py-2 px-3">{t('품목명')}</th>
                      <th className="py-2 px-3 text-right">{t('수량')}</th>
                      <th className="py-2 px-3 text-right">{t('단가')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                    {sample.items?.map((it, i) => (
                      <tr key={i}>
                        <td className="py-2 px-3 font-medium text-neutral-800 dark:text-neutral-200">{it.item_name}</td>
                        <td className="py-2 px-3 text-right">{formatNum(it.qty)}</td>
                        <td className="py-2 px-3 text-right">{formatNum(it.unit_cost || 0)} {t('원')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* History */}
            <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800">
              <SampleHistoryTimeline history={sample.history || []} />
            </div>
          </div>

          {/* Action Footer */}
          <div className="px-5 py-3 border-t border-neutral-200 dark:border-neutral-800 flex justify-between items-center bg-neutral-50 dark:bg-neutral-900/50">
            <span className="text-neutral-500 text-xs">
              {sample.status === 'CLOSED' ? t('종료') : t('상태 변경')}
            </span>
            <div className="flex gap-2">
              {sample.status === 'DRAFT' && (
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => handleAction('REQUESTED')}
                  className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg inline-flex items-center gap-1 font-medium"
                >
                  <Send className="w-3.5 h-3.5" />
                  {t('샘플 요청')}
                </button>
              )}
              {sample.status === 'REQUESTED' && (
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => handleAction('SHIPPED')}
                  className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg inline-flex items-center gap-1 font-medium"
                >
                  <Truck className="w-3.5 h-3.5" />
                  {t('출고 확정')}
                </button>
              )}
              {sample.status === 'SHIPPED' && (
                <button
                  type="button"
                  disabled={isProcessing}
                  onClick={() => handleAction('RETURNED')}
                  className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg inline-flex items-center gap-1 font-medium"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  {t('회수')}
                </button>
              )}
              {(sample.status === 'SHIPPED' || sample.status === 'RETURNED') && (
                <>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => handleAction('CLOSED', 'ACCEPTED')}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg inline-flex items-center gap-1 font-medium"
                  >
                    <Check className="w-3.5 h-3.5" />
                    {t('확인')}
                  </button>
                  <button
                    type="button"
                    disabled={isProcessing}
                    onClick={() => handleAction('CLOSED', 'REJECTED')}
                    className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg inline-flex items-center gap-1 font-medium"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    {t('반려')}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
