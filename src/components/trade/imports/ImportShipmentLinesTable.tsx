'use client';

import React from 'react';
import type { ImportLineItem } from './types';
import { formatForeign, formatKrw, formatNumber } from './types';

interface ImportShipmentLinesTableProps {
  t: (key: string) => string;
  lines: ImportLineItem[];
  currency: string;
}

export default function ImportShipmentLinesTable({
  t,
  lines,
  currency,
}: ImportShipmentLinesTableProps) {
  return (
    <div className="bg-white border border-gray-200 rounded-lg p-5 shadow-sm space-y-4">
      <h3 className="text-base font-bold text-gray-900 border-b border-gray-100 pb-2">
        {t('발주 및 수입 품목 내역')}
      </h3>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm divide-y divide-gray-200">
          <thead className="bg-gray-50 text-gray-600 font-medium">
            <tr>
              <th className="px-3 py-2 text-left">{t('품목명')}</th>
              <th className="px-3 py-2 text-right">{t('수량')}</th>
              <th className="px-3 py-2 text-right">{t('외화단가')}</th>
              <th className="px-3 py-2 text-right">{t('외화금액')}</th>
              <th className="px-3 py-2 text-right">{t('물품가 (원)')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {lines.map((l, idx) => (
              <tr key={idx} className="hover:bg-gray-50">
                <td className="px-3 py-2 font-medium text-gray-900">{l.item_name}</td>
                <td className="px-3 py-2 text-right">{formatNumber(l.qty)}</td>
                <td className="px-3 py-2 text-right font-mono">{formatForeign(l.unit_price_foreign, currency)}</td>
                <td className="px-3 py-2 text-right font-mono">{formatForeign(l.amount_foreign ?? l.qty * l.unit_price_foreign, currency)}</td>
                <td className="px-3 py-2 text-right font-medium">{formatKrw(l.goods_amount_krw || 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
