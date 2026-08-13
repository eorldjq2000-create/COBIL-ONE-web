'use client';

import React, { useState } from 'react';
import { ParcelTrackingData } from '@/app/api/external-apis/tracking/route';
import { SyncStatus } from '@/lib/external-apis/apiProxy';
import { useApiClient } from '@/lib/apiClient';
import { TrackingResult } from '@/lib/scm/carriers/dhl';

const OFFICIAL_TRACKING_URLS: Record<string, (invoice: string) => string> = {
  cjlogistics: (inv) => `https://www.cjlogistics.com/ko/tool/parcel/tracking?params=${inv}`,
  epost: (inv) => `https://service.epost.go.kr/trace.RetrieveRegiPrclDeliv.postal?sid1=${inv}`,
  lotte: (inv) => `https://www.lotteglogis.com/home/reservation/tracking/linkView?InvNo=${inv}`,
  hanjin: (inv) => `https://www.hanjin.com/kor/CMS/DeliveryMgr/ReachResult.do?mCode=MN038&schIng=Y&wblnumText2=${inv}`,
  logen: (inv) => `https://www.ilogen.com/web/personal/trace/${inv}`,
  dhl: (inv) => `https://www.dhl.com/kr-ko/home/tracking/tracking-express.html?submit=1&tracking-id=${inv}`,
  fedex: (inv) => `https://www.fedex.com/fedextrack/?trknbr=${inv}`,
};

interface ParcelTrackingModalProps {
  lang?: string;
  initialInvoice?: string;
  onClose?: () => void;
  poId?: string;
  itemId?: string;
  company_code?: string;
  itemName?: string;
  quantity?: number;
  warehouseId?: string;
}

export function ParcelTrackingModal({
  lang = 'ko',
  initialInvoice = '',
  onClose,
  poId,
  itemId,
  company_code,
  itemName,
  quantity,
  warehouseId,
}: ParcelTrackingModalProps) {
  const apiFetch = useApiClient();
  const [invoice, setInvoice] = useState(initialInvoice);
  const [courier, setCourier] = useState('cjlogistics');
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [manualMode, setManualMode] = useState(false);
  const [manualMessage, setManualMessage] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [data, setData] = useState<ParcelTrackingData | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('SYNCED');

  const texts = {
    ko: {
      title: '실시간 물류 배송 추적',
      invoicePlaceholder: '운송장 번호 입력',
      courierCj: 'CJ대한통운',
      courierPost: '우체국택배',
      courierLotte: '롯데택배',
      courierHanjin: '한진택배',
      courierLogen: '로젠택배',
      courierDhl: 'DHL Express',
      courierFedex: 'FedEx Express',
      btnSearch: '추적',
      receiver: '수령인',
      status: '배송 상태',
      delivered: '배달 완료',
      inTransit: '배송 중',
      syncOk: '실시간 동기화',
      syncDelayed: '일시적 캐시 사용',
      mockActive: 'Mock 데이터 사용 중',
      close: '닫기',
      officialSiteBtn: '공식 택배사 조회 페이지 열기 ↗',
      manualConfirmBtn: '입고 확인 (수동)',
      confirmSuccess: '입고 처리가 완료되었습니다.',
    },
    en: {
      title: 'Real-time Parcel Tracking',
      invoicePlaceholder: 'Enter Waybill / Invoice No',
      courierCj: 'CJ Logistics',
      courierPost: 'Korea Post',
      courierLotte: 'Lotte Global',
      courierHanjin: 'Hanjin Express',
      courierLogen: 'Logen Express',
      courierDhl: 'DHL Express',
      courierFedex: 'FedEx Express',
      btnSearch: 'Track',
      receiver: 'Recipient',
      status: 'Status',
      delivered: 'Delivered',
      inTransit: 'In Transit',
      syncOk: 'Real-time Synced',
      syncDelayed: 'Serving Cache',
      mockActive: 'Serving Mock Data',
      close: 'Close',
      officialSiteBtn: 'Open Carrier Tracking Site ↗',
      manualConfirmBtn: 'Confirm Goods Receipt (Manual)',
      confirmSuccess: 'Goods receipt confirmed successfully.',
    },
  };

  const t = lang === 'en' ? texts.en : texts.ko;

  const handleTrack = async () => {
    if (!invoice.trim()) return;
    setLoading(true);
    setManualMode(false);
    setManualMessage('');
    setData(null);

    try {
      if (courier === 'dhl' || courier === 'fedex') {
        const queryParams = new URLSearchParams({
          carrier: courier.toUpperCase(),
          tracking_number: invoice.trim(),
        });

        const res = await apiFetch(`/api/logistics/carriers?${queryParams.toString()}`);
        const json = await res.json();

        if (json.manualMode) {
          setManualMode(true);
          setManualMessage(
            json.message ||
              '관리자가 DHL/FedEx API를 연결하면 여기서 바로 실시간 조회할 수 있습니다. 지금은 공식 조회 페이지에서 확인해 주세요.'
          );
        } else if (json.success && json.tracking) {
          const tracking: TrackingResult = json.tracking;
          const isDelivered = tracking.status === 'DELIVERED';
          setData({
            courierName: tracking.carrier,
            invoiceNo: tracking.trackingNumber,
            receiverName: '고객님',
            itemLevel: isDelivered ? 4 : 2,
            statusText: tracking.statusText,
            isDelivered,
            steps: [
              {
                time: tracking.updated_at ? tracking.updated_at.slice(0, 16).replace('T', ' ') : '',
                location: tracking.location || 'Hub Terminal',
                status: tracking.statusText,
                description: `상태: ${tracking.statusText}${tracking.location ? ` (${tracking.location})` : ''}`,
              },
            ],
          });
          setSyncStatus('SYNCED');
        } else if (json.error) {
          setManualMode(true);
          setManualMessage(json.error);
        }
      } else {
        const queryParams = new URLSearchParams({
          courier,
          invoice,
        });
        if (poId) queryParams.append('po_id', poId);
        if (itemId) queryParams.append('item_id', itemId);
        if (company_code) queryParams.append('company_code', company_code);
        if (itemName) queryParams.append('item_name', itemName);
        if (quantity) queryParams.append('qty', String(quantity));
        if (warehouseId) queryParams.append('warehouse', warehouseId);

        const res = await apiFetch(`/api/external-apis/tracking?${queryParams.toString()}`);
        const json = await res.json();

        if (json.manualMode) {
          setManualMode(true);
          setManualMessage(
            json.message ||
              '관리자가 배송조회 API를 연결하면 여기서 바로 실시간 조회할 수 있습니다. 지금은 아래 링크로 직접 확인해 주세요.'
          );
        } else if (json.success && json.data) {
          setData(json.data);
          setSyncStatus(json.syncStatus);
        }
      }
    } catch {
      setSyncStatus('MOCK_ACTIVE');
    } finally {
      setLoading(false);
    }
  };

  const handleManualConfirm = async () => {
    if (!poId || !itemId || !company_code) return;
    setConfirming(true);
    try {
      const queryParams = new URLSearchParams({
        manual_confirm: 'true',
        po_id: poId,
        item_id: itemId,
        company_code,
        invoice,
        courier,
      });
      if (itemName) queryParams.append('item_name', itemName);
      if (quantity) queryParams.append('qty', String(quantity));
      if (warehouseId) queryParams.append('warehouse', warehouseId);

      const res = await apiFetch(`/api/external-apis/tracking?${queryParams.toString()}`);
      const json = await res.json();
      if (json.success && json.manuallyConfirmed) {
        setConfirmed(true);
      }
    } catch (err) {
      console.error('Failed to manually confirm receipt:', err);
    } finally {
      setConfirming(false);
    }
  };

  const openOfficialSite = () => {
    const getUrl = OFFICIAL_TRACKING_URLS[courier];
    const url = getUrl ? getUrl(invoice.trim()) : `https://www.google.com/search?q=${encodeURIComponent(courier + ' ' + invoice)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const hasConfirmProps = Boolean(poId && itemId && company_code);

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
          <option value="hanjin">{t.courierHanjin}</option>
          <option value="logen">{t.courierLogen}</option>
          <option value="dhl">{t.courierDhl}</option>
          <option value="fedex">{t.courierFedex}</option>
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

      {manualMode && (
        <div className="space-y-4 bg-slate-950/60 p-4 rounded-xl border border-amber-800/50">
          <div className="text-xs text-amber-300 leading-relaxed">
            {manualMessage}
          </div>

          <div className="flex flex-col gap-2 pt-2">
            <button
              onClick={openOfficialSite}
              className="w-full py-2.5 bg-amber-600 hover:bg-amber-500 text-xs font-semibold rounded-lg text-white transition-all shadow-md"
            >
              {t.officialSiteBtn}
            </button>

            {hasConfirmProps && !confirmed && (
              <button
                onClick={handleManualConfirm}
                disabled={confirming}
                className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold rounded-lg text-white transition-all disabled:opacity-50 shadow-md"
              >
                {confirming ? '...' : t.manualConfirmBtn}
              </button>
            )}

            {confirmed && (
              <div className="text-center text-xs font-semibold text-emerald-400 py-1">
                ✓ {t.confirmSuccess}
              </div>
            )}
          </div>
        </div>
      )}

      {data && !manualMode && (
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
                  <div className="font-semibold text-slate-200">
                    {step.status} - <span className="text-blue-400">{step.location}</span>
                  </div>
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
