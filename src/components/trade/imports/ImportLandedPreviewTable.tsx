'use client';

import React from 'react';
import type { ImportShipment } from './types';
import { formatKrw, formatNumber } from './types';

interface ImportLandedPreviewTableProps {
  t: (key: string) => string;
  shipment: ImportShipment;
  totalCosts: number;
}

export default function ImportLandedPreviewTable({
  t,
  shipment,
  totalCosts,
}: ImportLandedPreviewTableProps) {
  const totalGoods = shipment.lines.reduce((acc, l) => acc + (l.goods_amount_krw || 0), 0);
  const totalDuty = shipment.customs?.duty || 0;
  const totalFee = shipment.customs?.fee || 0;
  const grandLandedTotal = totalGoods + totalDuty + totalFee + totalCosts;

  return (
    <div className="bg-white border border-gray-200 rounded-lg p-5 shadow-sm space-y-4">
      <h3 className="text-base font-bold text-gray-900 border-b border-gray-100 pb-2">
        {t('입고 원가 미리보기')}
      </h3>
      <div className="overflow-x-auto">
        <table className="min-w-full text-sm divide-y divide-gray-200">
          <thead className="bg-gray-50 text-gray-600 font-medium">
            <tr>
              <th className="px-3 py-2 text-left">{t('품목')}</th>
              <th className="px-3 py-2 text-right">{t('수량')}</th>
              <th className="px-3 py-2 text-right">{t('물품가 (원)')}</th>
              <th className="px-3 py-2 text-right">{t('관세')}</th>
              <th className="px-3 py-2 text-right">{t('부대비용')}</th>
              <th className="px-3 py-2 text-right font-bold text-blue-700">{t('입고 단가')}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {shipment.lines.map((l, idx) => (
              <tr key={idx} className="hover:bg-gray-50">
                <td className="px-3 py-2 font-medium text-gray-900">{l.item_name}</td>
                <td className="px-3 py-2 text-right">{formatNumber(l.qty)}</td>
                <td className="px-3 py-2 text-right">{formatKrw(l.goods_amount_krw || 0)}</td>
                <td className="px-3 py-2 text-right">{formatKrw(l.allocated_duty_krw || 0)}</td>
                <td className="px-3 py-2 text-right">{formatKrw(l.allocated_extra_cost_krw || 0)}</td>
                <td className="px-3 py-2 text-right font-bold text-blue-700">{formatKrw(l.landed_unit_cost_krw || 0)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-gray-50 font-semibold text-gray-800">
            <tr>
              <td className="px-3 py-2">{t('총계')}</td>
              <td className="px-3 py-2 text-right">{formatNumber(shipment.lines.reduce((a, l) => a + l.qty, 0))}</td>
              <td className="px-3 py-2 text-right">{formatKrw(totalGoods)}</td>
              <td className="px-3 py-2 text-right">{formatKrw(totalDuty)}</td>
              <td className="px-3 py-2 text-right">{formatKrw(totalFee + totalCosts)}</td>
              <td className="px-3 py-2 text-right text-blue-700">{formatKrw(grandLandedTotal)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}
