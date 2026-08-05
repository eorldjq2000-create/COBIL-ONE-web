'use client';

import React, { useState } from 'react';
import { ParcelTrackingData } from '@/app/api/external-apis/tracking/route';
import { SyncStatus } from '@/lib/external-apis/apiProxy';

interface ParcelTrackingModalProps {
  lang?: string;
  initialInvoice?: string;
  onClose?: () => void;
}

export function ParcelTrackingModal({ lang = 'ko', initialInvoice = '', onClose }: ParcelTrackingModalProps) {
  const [invoice, setInvoice] = useState(initialInvoice);
  const [courier, setCourier] = useState('cjlogistics');
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<ParcelTrackingData | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('SYNCED');

  const texts = {
    ko: {
      title: '실시간 물류 배송 추적',
      invoicePlaceholder: '운송장 번호 입력',
      courierCj: 'CJ대한통운',
      courierPost: '우체국택배',
      courierLotte: '롯데택배',
      btnSearch: '추적',
      receiver: '수령인',
      status: '배송 상태',
      delivered: '배달 완료',
      inTransit: '배송 중',
      syncOk: '실시간 동기화',
      syncDelayed: '일시적 캐시 사용',
      mockActive: 'Mock 데이터 사용 중',
      close: '닫기',
    },
    en: {
      title: 'Real-time Parcel Tracking',
      invoicePlaceholder: 'Enter Waybill / Invoice No',
      courierCj: 'CJ Logistics',
      courierPost: 'Korea Post',
      courierLotte: 'Lotte Global',
      btnSearch: 'Track',
      receiver: 'Recipient',
      status: 'Status',
      delivered: 'Delivered',
      inTransit: 'In Transit',
      syncOk: 'Real-time Synced',
      syncDelayed: 'Serving Cache',
      mockActive: 'Serving Mock Data',
      close: 'Close',
    },
  };

  const t = lang === 'en' ? texts.en : texts.ko;

  const handleTrack = async () => {
    if (!invoice.trim()) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/external-apis/tracking?courier=${courier}&invoice=${encodeURIComponent(invoice)}`);
      const json = await res.json();
      if (json.success && json.data) {
        setData(json.data);
        setSyncStatus(json.syncStatus);
      }
    } catch {
      setSyncStatus('MOCK_ACTIVE');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-6 bg-slate-900 border border-slate-700/80 rounded-2xl max-w-lg w-full text-slate-100 space-y-4 shadow-2xl backdrop-blur-xl">
      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
        <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
          <span>📦</span> {t.title}
        </h3>
        {onClose && (
          <button onClick={onClose} className="text-slate-400 hover:text-white text-sm">
            ✕
          </button>
        )}
      </div>

      <div className="flex items-center gap-2">
        <select
          value={courier}
          onChange={(e) => setCourier(e.target.value)}
          className="bg-slate-800 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-200"
        >
          <option value="cjlogistics">{t.courierCj}</option>
          <option value="epost">{t.courierPost}</option>
          <option value="lotte">{t.courierLotte}</option>
        </select>
        <input
          type="text"
          value={invoice}
          onChange={(e) => setInvoice(e.target.value)}
          placeholder={t.invoicePlaceholder}
          className="flex-1 bg-slate-800/90 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-blue-500"
        />
        <button
          onClick={handleTrack}
          disabled={loading}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-xs font-semibold rounded-lg text-white transition-all disabled:opacity-50"
        >
          {loading ? '...' : t.btnSearch}
        </button>
      </div>

      {data && (
        <div className="space-y-3 bg-slate-950/60 p-4 rounded-xl border border-slate-800/80">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">
              {t.receiver}: <strong className="text-slate-200">{data.receiverName}</strong>
            </span>
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-mono ${
                syncStatus === 'SYNCED'
                  ? 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                  : 'bg-indigo-950 text-indigo-400 border border-indigo-800'
              }`}
            >
              {syncStatus === 'SYNCED' ? t.syncOk : syncStatus === 'DELAYED_FALLBACK' ? t.syncDelayed : t.mockActive}
            </span>
          </div>

          <div className="space-y-2 mt-2">
            {data.steps.map((step, idx) => (
              <div key={idx} className="flex items-start gap-3 text-xs border-l-2 border-blue-500/60 pl-3 py-1">
                <div>
                  <div className="font-semibold text-slate-200">{step.status} - <span className="text-blue-400">{step.location}</span></div>
                  <div className="text-[11px] text-slate-400">{step.description}</div>
                  <div className="text-[10px] text-slate-500 font-mono mt-0.5">{step.time}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
