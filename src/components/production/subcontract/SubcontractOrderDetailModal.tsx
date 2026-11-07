"use client";

import React from 'react';
import ModalPortal from '@/components/common/ModalPortal';
import { useLanguage } from '@/contexts/LanguageContext';
import { X, Send, ArrowDownToLine, Receipt, Info } from 'lucide-react';
import type { SubcontractOrderSummary } from './SubcontractOrderList';
import { getStatusBadgeClass } from './subcontractUtils';

interface Props {
  isOpen: boolean;
  order: SubcontractOrderSummary | null;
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
        <div className="w-full max-w-lg rounded-xl bg-white p-6 shadow-xl dark:bg-slate-900">
          <div className="flex items-center justify-between border-b pb-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-bold text-slate-900 dark:text-white">{order.document_no}</h3>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${getStatusBadgeClass(order.status)}`}>
                {order.status}
              </span>
            </div>
            <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-600">
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="mt-4 space-y-4">
            <div className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-4 text-xs dark:bg-slate-800/60">
              <div>
                <span className="text-slate-500">{t('외주처')}</span>
                <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">{order.subcontractor_name}</p>
              </div>
              <div>
                <span className="text-slate-500">{t('발주일자')}</span>
                <p className="mt-0.5 font-semibold text-slate-900 dark:text-white">{order.order_date}</p>
              </div>
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
              <div className="flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-200">
                <Info className="h-4 w-4 shrink-0 text-blue-500" />
                <span>{t('상세 품목 및 입출고·정산 안내')}</span>
              </div>
              <p className="mt-1">
                {t('외주 가공품목, 사급자재 및 정산 상세 내역은 서버 자원(subcontract-order-lines 등) 보강 후 제공됩니다.')}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-4 dark:border-slate-800">
              <div className="flex gap-2">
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
                <button
                  type="button"
                  onClick={onOpenSettle}
                  className="flex items-center rounded bg-purple-50 px-3 py-1.5 text-xs font-semibold text-purple-700 hover:bg-purple-100 dark:bg-purple-900/30 dark:text-purple-300"
                >
                  <Receipt className="mr-1 h-3.5 w-3.5" />
                  {t('외주 정산')}
                </button>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded px-4 py-1.5 text-xs text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                {t('닫기')}
              </button>
            </div>
          </div>
        </div>
      </div>
    </ModalPortal>
  );
}
