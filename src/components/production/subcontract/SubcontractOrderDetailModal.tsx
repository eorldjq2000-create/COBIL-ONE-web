"use client";

import React, { useState } from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { X, Send, ArrowDownToLine, Receipt } from 'lucide-react';
import type { SubcontractOrder } from '@/lib/production/subcontract/types';
import { formatKrw, formatNumber, getStatusBadgeClass } from './subcontractUtils';

interface Props {
  isOpen: boolean;
  order: SubcontractOrder | null;
  onClose: () => void;
  onOpenIssue: () => void;
  onOpenReceive: () => void;
  onOpenSettle: () => void;
}

export function SubcontractOrderDetailModal({
  isOpen,
  order,
  onClose,
  onOpenIssue,
  onOpenReceive,
  onOpenSettle,
}: Props) {
  const { t } = useLanguage();

  if (!isOpen || !order) return null;

  return (
    <ModalPortal>
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
        <div className="w-full max-w-2xl rounded-xl bg-white p-6 shadow-xl dark:bg-slate-900">
          <div className="flex items-center justify-between border-b pb-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">{order.no}</h3>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${getStatusBadgeClass(order.status)}`}>
                {order.status}
              </span>
            </div>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800/60 md:grid-cols-4">
              <div>
                <span className="text-slate-500">{t('외주처')}</span>
                <p className="font-semibold text-slate-900 dark:text-white">{order.subcontractor_name}</p>
              </div>
              <div>
                <span className="text-slate-500">{t('공정')}</span>
                <p className="font-semibold text-slate-900 dark:text-white">{order.process_name}</p>
              </div>
              <div>
                <span className="text-slate-500">{t('가공품')}</span>
                <p className="font-semibold text-slate-900 dark:text-white">{order.item_name}</p>
              </div>
              <div>
                <span className="text-slate-500">{t('발주 / 입고량')}</span>
                <p className="font-semibold text-slate-900 dark:text-white">
                  {formatNumber(order.received_qty)} / {formatNumber(order.qty)}
                </p>
              </div>
              <div>
                <span className="text-slate-500">{t('가공 단가')}</span>
                <p className="font-semibold text-slate-900 dark:text-white">{formatKrw(order.unit_price)}</p>
              </div>
              <div>
                <span className="text-slate-500">{t('정산 누계')}</span>
                <p className="font-semibold text-purple-600 dark:text-purple-400">{formatKrw(order.settled_amount || 0)}</p>
              </div>
              <div>
                <span className="text-slate-500">{t('납기일')}</span>
                <p className="font-semibold text-slate-900 dark:text-white">{order.due_date || '-'}</p>
              </div>
              <div>
                <span className="text-slate-500">{t('불량 수량')}</span>
                <p className="font-semibold text-rose-600">{formatNumber(order.defect_qty || 0)}</p>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-bold text-slate-700 dark:text-slate-300">{t('사급 자재 현황')}</h4>
              <div className="mt-1.5 overflow-x-auto rounded border dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100 dark:bg-slate-800">
                    <tr>
                      <th className="p-2">{t('자재')}</th>
                      <th className="p-2 text-right">{t('1개당')}</th>
                      <th className="p-2 text-right">{t('출고')}</th>
                      <th className="p-2 text-right">{t('소요')}</th>
                      <th className="p-2 text-right">{t('손실')}</th>
                      <th className="p-2 text-right">{t('외주처 잔량')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y dark:divide-slate-800">
                    {order.materials.map((m) => {
                      const remainingAtSub = Math.max(0, (m.issued_qty || 0) - ((m.consumed_qty || 0) + (m.loss_qty || 0)));
                      return (
                        <tr key={m.item_id}>
                          <td className="p-2 font-medium">{m.item_name}</td>
                          <td className="p-2 text-right text-slate-500">{m.qty_per_unit}</td>
                          <td className="p-2 text-right font-semibold text-blue-600">{formatNumber(m.issued_qty)}</td>
                          <td className="p-2 text-right text-slate-700 dark:text-slate-300">{formatNumber(m.consumed_qty)}</td>
                          <td className="p-2 text-right text-rose-500">{formatNumber(m.loss_qty)}</td>
                          <td className="p-2 text-right font-semibold text-emerald-600">{formatNumber(remainingAtSub)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4 dark:border-slate-800">
              <div className="flex gap-2">
                {order.status !== 'CANCELLED' && order.status !== 'SETTLED' && (
                  <>
                    <button
                      type="button"
                      onClick={onOpenIssue}
                      className="flex items-center rounded bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 dark:bg-blue-900/30 dark:text-blue-300"
                    >
                      <Send className="mr-1 h-3.5 w-3.5" />
                      {t('사급 출고')}
                    </button>
                    <button
                      type="button"
                      onClick={onOpenReceive}
                      className="flex items-center rounded bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-900/30 dark:text-emerald-300"
                    >
                      <ArrowDownToLine className="mr-1 h-3.5 w-3.5" />
                      {t('가공품 입고')}
                    </button>
                  </>
                )}
                {order.status !== 'SETTLED' && order.status !== 'CANCELLED' && order.received_qty > 0 && (
                  <button
                    type="button"
                    onClick={onOpenSettle}
                    className="flex items-center rounded bg-purple-50 px-3 py-1.5 text-xs font-semibold text-purple-700 hover:bg-purple-100 dark:bg-purple-900/30 dark:text-purple-300"
                  >
                    <Receipt className="mr-1 h-3.5 w-3.5" />
                    {t('외주 정산')}
                  </button>
                )}
              </div>
              <button type="button" onClick={onClose} className="rounded px-4 py-1.5 text-xs text-slate-600 hover:bg-slate-100">
                {t('닫기')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
