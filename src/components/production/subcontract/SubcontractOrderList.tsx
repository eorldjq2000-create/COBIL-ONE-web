"use client";

import React from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import type { SubcontractOrder } from '@/lib/production/subcontract/types';
import { formatKrw, formatNumber, getStatusBadgeClass } from './subcontractUtils';

interface Props {
  orders: SubcontractOrder[];
  loading: boolean;
  onSelectOrder: (order: SubcontractOrder) => void;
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
              <th className="p-3">{t('공정')}</th>
              <th className="p-3">{t('가공품')}</th>
              <th className="p-3 text-right">{t('발주 수량')}</th>
              <th className="p-3 text-right">{t('입고 수량')}</th>
              <th className="p-3 text-right">{t('가공 단가')}</th>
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
                <td className="p-3 font-semibold text-slate-900 dark:text-white">{o.no}</td>
                <td className="p-3 font-medium text-slate-700 dark:text-slate-300">{o.subcontractor_name}</td>
                <td className="p-3 text-slate-600 dark:text-slate-400">{o.process_name}</td>
                <td className="p-3 text-slate-900 dark:text-white">
                  <div>{o.item_name}</div>
                  <div className="text-[10px] text-slate-400">{o.sku_code}</div>
                </td>
                <td className="p-3 text-right font-medium text-slate-800 dark:text-slate-200">{formatNumber(o.qty)}</td>
                <td className="p-3 text-right font-semibold text-emerald-600 dark:text-emerald-400">
                  {formatNumber(o.received_qty)}
                </td>
                <td className="p-3 text-right font-medium text-slate-700 dark:text-slate-300">{formatKrw(o.unit_price)}</td>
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
