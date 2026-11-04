'use client';

import React, { useState } from 'react';
import type { ImportShipment } from './types';
import ImportShipmentLinesTable from './ImportShipmentLinesTable';

interface ImportShipmentTabProps {
  t: (key: string) => string;
  shipment: ImportShipment;
  onUpdate: (updated: ImportShipment) => void;
}

export default function ImportShipmentTab({
  t,
  shipment,
  onUpdate,
}: ImportShipmentTabProps) {
  const [blNo, setBlNo] = useState(shipment.bl_no || '');
  const [carrier, setCarrier] = useState(shipment.carrier || '');
  const [departureDate, setDepartureDate] = useState(shipment.departure_date || '');
  const [eta, setEta] = useState(shipment.eta || '');
  const [arrivedAt, setArrivedAt] = useState(shipment.arrived_at || '');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const handleSaveShipment = async (nextStatus?: string) => {
    try {
      setSaving(true);
      setMsg(null);
      const payload: Record<string, any> = {
        bl_no: blNo || undefined, carrier: carrier || undefined,
        departure_date: departureDate || undefined, eta: eta || undefined,
        arrived_at: arrivedAt || undefined,
      };
      if (nextStatus) payload.status = nextStatus;

      const res = await fetch(`/api/trade/imports/${shipment.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || '수정 실패');
      onUpdate(data.shipment);
      setMsg(t('선적 정보가 저장되었습니다.'));
    } catch {
      setMsg(t('선적 정보 저장 중 오류가 발생했습니다.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <ImportShipmentLinesTable t={t} lines={shipment.lines} currency={shipment.currency} />

      <div className="bg-white border border-gray-200 rounded-lg p-5 shadow-sm space-y-4">
        <h3 className="text-base font-bold text-gray-900 border-b border-gray-100 pb-2">
          {t('선적 서류 및 B/L 정보')}
        </h3>

        {msg && <div className="p-3 bg-blue-50 text-blue-700 text-sm rounded-md border border-blue-200">{msg}</div>}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">{t('B/L 번호')}</label>
            <input
              type="text"
              value={blNo}
              onChange={(e) => setBlNo(e.target.value)}
              placeholder="MSKU12345678"
              className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-md text-sm font-mono"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">{t('선사 / 운송사')}</label>
            <input
              type="text"
              value={carrier}
              onChange={(e) => setCarrier(e.target.value)}
              placeholder="MAERSK / EVERGREEN"
              className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-md text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">{t('출항일자')}</label>
            <input
              type="date"
              value={departureDate}
              onChange={(e) => setDepartureDate(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-md text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">{t('도착예정일 (ETA)')}</label>
            <input
              type="date"
              value={eta}
              onChange={(e) => setEta(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-md text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-700 mb-1">{t('도착일자')}</label>
            <input
              type="date"
              value={arrivedAt}
              onChange={(e) => setArrivedAt(e.target.value)}
              className="w-full min-h-[44px] px-3 py-2 border border-gray-300 rounded-md text-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-gray-100">
          <a
            href="/orders/trade-docs"
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs text-blue-600 hover:underline min-h-[44px] inline-flex items-center"
          >
            {t('무역서류 인식 서비스 열기 ↗')}
          </a>

          <div className="flex gap-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => handleSaveShipment()}
              className="min-h-[44px] px-4 py-2 border border-gray-300 text-gray-700 text-sm font-medium rounded-lg hover:bg-gray-50"
            >
              {saving ? t('저장 중...') : t('정보 저장')}
            </button>
            {shipment.status === 'ORDERED' && (
              <button
                type="button"
                disabled={saving || !blNo}
                onClick={() => handleSaveShipment('SHIPPED')}
                className="min-h-[44px] px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-lg disabled:opacity-50"
              >
                {t('선적 완료 처리')}
              </button>
            )}
            {shipment.status === 'SHIPPED' && (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleSaveShipment('ARRIVED')}
                className="min-h-[44px] px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium rounded-lg"
              >
                {t('입항 / 도착 완료 처리')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
