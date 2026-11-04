"use client";

import React, { useState, useEffect } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { X, Layers, AlertCircle } from 'lucide-react';
import type { SubcontractorBalance } from '@/lib/production/subcontract/types';
import { formatKrw, formatNumber } from './subcontractUtils';

interface Props {
  isOpen: boolean;
  subcontractorId: string | null;
  subcontractorName: string | null;
  onClose: () => void;
}

export function SubcontractBalanceModal({ isOpen, subcontractorId, subcontractorName, onClose }: Props) {
  const { t } = useLanguage();
  const [balance, setBalance] = useState<SubcontractorBalance | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!isOpen || !subcontractorId) return;
    setLoading(true);
    fetch(`/api/production/subcontract/subcontractors/${subcontractorId}/balance?name=${encodeURIComponent(subcontractorName || '')}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.balance) setBalance(data.balance);
      })
      .finally(() => setLoading(false));
  }, [isOpen, subcontractorId, subcontractorName]);

  if (!isOpen || !subcontractorId) return null;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl dark:bg-slate-900">
          <div className="flex items-center justify-between border-b pb-3 dark:border-slate-800">
            <div>
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">{t('외주처 현황 및 잔여 재고')}</h3>
              <p className="text-xs text-slate-500">{subcontractorName}</p>
            </div>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600">
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="mt-4 space-y-4">
            {loading ? (
              <div className="py-8 text-center text-sm text-slate-500">{t('현황을 불러오는 중...')}</div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
                    <span className="text-xs text-slate-500">{t('외주처 보관 자재 총량')}</span>
                    <div className="mt-1 flex items-baseline gap-1 text-xl font-bold text-blue-600 dark:text-blue-400">
                      <span>{formatNumber(balance?.total_material_qty || 0)}</span>
                    </div>
                  </div>
                  <div className="rounded-lg bg-slate-50 p-3 dark:bg-slate-800/60">
                    <span className="text-xs text-slate-500">{t('미정산 가공비')}</span>
                    <div className="mt-1 flex items-baseline gap-1 text-xl font-bold text-purple-600 dark:text-purple-400">
                      <span>{formatKrw(balance?.unsettled_amount || 0)}</span>
                    </div>
                  </div>
                </div>

                <div>
                  <h4 className="flex items-center text-xs font-semibold text-slate-600 dark:text-slate-400">
                    <Layers className="mr-1 h-3.5 w-3.5" />
                    {t('외주처 창고 자재 잔여 목록')}
                  </h4>
                  <div className="mt-2 max-h-48 overflow-y-auto rounded border dark:border-slate-800">
                    {balance?.materials && balance.materials.length > 0 ? (
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-100 dark:bg-slate-800">
                          <tr>
                            <th className="p-2">{t('자재명')}</th>
                            <th className="p-2">{t('SKU')}</th>
                            <th className="p-2 text-right">{t('현재고')}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y dark:divide-slate-800">
                          {balance.materials.map((m) => (
                            <tr key={m.item_id}>
                              <td className="p-2 font-medium">{m.item_name}</td>
                              <td className="p-2 text-slate-500">{m.sku_code}</td>
                              <td className="p-2 text-right font-semibold text-blue-600">{formatNumber(m.quantity)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (
                      <div className="flex items-center justify-center py-6 text-xs text-slate-400">
                        <AlertCircle className="mr-1 h-4 w-4" />
                        {t('외주처에 보관 중인 잔여 자재가 없습니다.')}
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}
            <div className="flex justify-end border-t pt-3 dark:border-slate-800">
              <button type="button" onClick={onClose} className="rounded bg-slate-100 px-4 py-2 text-sm text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300">
                {t('닫기')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
