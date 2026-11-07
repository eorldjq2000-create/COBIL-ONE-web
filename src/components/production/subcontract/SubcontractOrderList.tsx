"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { SubcontractOrderStatus } from '@/lib/production/subcontract/types';
import { getStatusBadgeClass } from './subcontractUtils';

export interface SubcontractOrderSummary {
  id: string;
  document_no: string;
  subcontractor_id: string;
  subcontractor_name: string;
  order_date: string;
  status: SubcontractOrderStatus;
}

interface Props {
  orders: SubcontractOrderSummary[];
  loading: boolean;
  onSelectOrder: (order: SubcontractOrderSummary) => void;
}

export function SubcontractOrderList({ orders, loading, onSelectOrder }: Props) {
  const { t } = useLanguage();

  if (loading) {
    return <div className="py-12 text-center text-sm text-slate-500">{t('외주 발주 목록을 불러오는 중...')}</div>;
  }

  if (orders.length === 0) {
    return (
      <div className="rounded-xl border border-dashed py-12 text-center dark:border-slate-800">
        <p className="text-sm text-slate-500">{t('등록된 외주 발주 내역이 없습니다.')}</p>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b bg-slate-50 font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
            <tr>
              <th className="p-3">{t('번호')}</th>
              <th className="p-3">{t('외주처')}</th>
              <th className="p-3">{t('발주일자')}</th>
              <th className="p-3 text-center">{t('상태')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {orders.map((o) => (
              <tr
                key={o.id}
                onClick={() => onSelectOrder(o)}
                className="cursor-pointer transition hover:bg-slate-50 dark:hover:bg-slate-800/50"
              >
                <td className="p-3 font-semibold text-slate-900 dark:text-white">{o.document_no}</td>
                <td className="p-3 font-medium text-slate-700 dark:text-slate-300">{o.subcontractor_name}</td>
                <td className="p-3 text-slate-600 dark:text-slate-400">{o.order_date}</td>
                <td className="p-3 text-center">
                  <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${getStatusBadgeClass(o.status)}`}>
                    {o.status}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
