"use client";

import React, { useState } from 'react';
import { X } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { ShipmentTracker } from '@/components/dashboard/ShipmentTracker';
import { Shipment } from './types';

interface ShipmentsTableProps {
  shipments: Shipment[];
  loading: boolean;
}

export function ShipmentsTable({ shipments, loading }: ShipmentsTableProps) {
  const { t } = useLanguage();
  const [selectedShipment, setSelectedShipment] = useState<Shipment | null>(null);

  return (
    <div className="bg-white dark:bg-slate-900 rounded-[24px] border border-slate-100 dark:border-slate-800 p-6 shadow-sm">
      <h2 className="text-lg font-black text-slate-800 dark:text-white mb-4">
        {t('실시간 출하 및 배송 지시 대장')}
      </h2>
      {loading ? (
        <div className="text-center py-12 text-slate-400">{t('출하 대장을 로딩 중입니다...')}</div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm text-slate-600 dark:text-slate-300">
            <thead>
              <tr className="bg-slate-50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800 text-slate-400 font-semibold text-xs">
                <th className="px-6 py-4">{t('출하 송장 ID')}</th>
                <th className="px-6 py-4">{t('수주서 번호')}</th>
                <th className="px-6 py-4">{t('배송 택배사')}</th>
                <th className="px-6 py-4">{t('운송장 번호')}</th>
                <th className="px-6 py-4">{t('현재 상태')}</th>
              </tr>
            </thead>
            <tbody>
              {shipments.map((s) => {
                const currentStatus = s.status_history?.[s.status_history.length - 1]?.status || 'READY';
                return (
                  <tr
                    key={s.id}
                    onClick={() => setSelectedShipment(s)}
                    className="border-b border-slate-50 dark:border-slate-800 hover:bg-slate-50/50 dark:hover:bg-slate-800/30 cursor-pointer transition-colors"
                  >
                    <td className="px-6 py-4 font-mono font-semibold text-slate-800 dark:text-slate-100">
                      {s.id.slice(0, 8).toUpperCase()}
                    </td>
                    <td className="px-6 py-4 font-mono">{s.order_number}</td>
                    <td className="px-6 py-4">{s.carrier || 'CJ대한통운'}</td>
                    <td className="px-6 py-4 font-mono">{s.invoice_no || '654-991823'}</td>
                    <td className="px-6 py-4">
                      <span
                        className={`px-2.5 py-1 text-xs font-semibold rounded-full border ${
                          currentStatus === 'DELIVERED'
                            ? 'bg-emerald-50 text-emerald-600 border-emerald-100 dark:bg-emerald-500/10 dark:text-emerald-400'
                            : 'bg-indigo-50 text-indigo-600 border-indigo-100 dark:bg-indigo-500/10 dark:text-indigo-400'
                        }`}
                      >
                        {currentStatus === 'DELIVERED' ? t('배송 완료') : t('배송 진행중')}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* 배송 상태 추적 모달 */}
      {selectedShipment && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white/80 dark:bg-slate-900/80 rounded-[32px] border border-white/20 shadow-2xl w-full max-w-2xl relative overflow-hidden">
            <button
              className="absolute top-4 right-4 p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-full z-50 cursor-pointer"
              onClick={() => setSelectedShipment(null)}
            >
              <X className="w-5 h-5 text-slate-400" />
            </button>
            <ShipmentTracker
              shipmentId={selectedShipment.invoice_no}
              statusHistory={selectedShipment.status_history || []}
            />
          </div>
        </div>
      )}
    </div>
  );
}
