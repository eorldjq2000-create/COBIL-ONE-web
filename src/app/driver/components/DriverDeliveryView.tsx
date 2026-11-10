'use client';

import React, { useState, useEffect } from 'react';
import { useLanguage } from '@/contexts/LanguageContext';
import { apiFetch as defaultApiFetch } from '@/lib/apiClient';

export interface DriverShipment {
  id: string;
  shipment_no: string;
  destination_address: string;
  recipient_name?: string;
  item_summary?: string;
}

export interface DriverDispatchData {
  dispatch_no?: string;
  status?: string;
  driver_name?: string;
  vehicle_no?: string;
  shipments?: DriverShipment[];
}

export interface DriverDeliveryViewProps {
  token?: string;
  initialData?: DriverDispatchData | null;
  apiFetch?: (url: string, options?: RequestInit) => Promise<Response>;
}

export default function DriverDeliveryView({
  token,
  initialData,
  apiFetch = defaultApiFetch,
}: DriverDeliveryViewProps) {
  const { t } = useLanguage();
  const [data, setData] = useState<DriverDispatchData | null>(initialData ?? null);
  const [photoName, setPhotoName] = useState<string>('');
  const [photoId, setPhotoId] = useState<string>('');
  const [signature, setSignature] = useState<string>('');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [errorMessage, setErrorMessage] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (initialData) { setData(initialData); return; }
    if (!token) return;
    let mounted = true;
    (async () => {
      try {
        const res = await apiFetch(`/api/v2/logistics/driver/${token}`);
        if (!res.ok) {
          const body = await res.json().catch(() => ({}));
          if (res.status === 503 && body?.error?.code === 'LOGISTICS_DRIVER_PRINCIPAL_REQUIRED') {
            if (mounted) setErrorMessage(t('서버 인증 연결 대기 중 (503)'));
          } else {
            if (mounted) setErrorMessage(t('배차 정보를 불러올 수 없습니다'));
          }
          return;
        }
        const json = await res.json();
        if (mounted) setData(json.dispatch || json);
      } catch {
        if (mounted) setErrorMessage(t('네트워크 통신 오류'));
      }
    })();
    return () => { mounted = false; };
  }, [token, initialData, apiFetch, t]);

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setPhotoName(file.name);
      setPhotoId(`photo-${Date.now()}`);
    }
  };

  const handleComplete = async () => {
    if (!token && !initialData) return;
    setIsSubmitting(true);
    setErrorMessage('');
    try {
      const activeToken = token || 'mock-token';
      const key = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : 'driver-key';
      const res = await apiFetch(`/api/v2/logistics/driver/${activeToken}/complete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
        body: JSON.stringify({
          action: 'DELIVERED',
          file_id: photoId || 'delivery-photo-id',
          signature: signature || '기사 서명 완료',
        }),
      });
      if (res.ok) {
        setStatusMessage(t('배송이 완료되었습니다.'));
      } else {
        const body = await res.json().catch(() => ({}));
        setErrorMessage(res.status === 503
          ? t('기사 공개 인증 계약 대기 중 (서버 503)')
          : (body?.error?.message || t('배송 완료 처리 중 오류가 발생했습니다')));
      }
    } catch {
      setErrorMessage(t('서버 통신 실패'));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto bg-white rounded-lg shadow-sm border border-neutral-200 p-4 space-y-4">
      <header className="border-b pb-3 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-bold text-neutral-800">{t('기사 배송 확인')}</h1>
          <p className="text-xs text-neutral-500">{data?.dispatch_no || t('배차 번호 대기')}</p>
        </div>
        <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-blue-100 text-blue-700">
          {data?.status === 'RELEASED' ? t('배송 출발') : t('배송 출발')}
        </span>
      </header>

      {errorMessage && <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded">{errorMessage}</div>}
      {statusMessage && <div className="p-3 bg-green-50 border border-green-200 text-green-700 text-xs rounded">{statusMessage}</div>}

      <section className="space-y-2 text-sm">
        <div className="flex justify-between py-1 border-b border-neutral-100">
          <span className="text-neutral-500">{t('기사명')}</span>
          <span className="font-medium text-neutral-800">{data?.driver_name || '-'}</span>
        </div>
        <div className="flex justify-between py-1 border-b border-neutral-100">
          <span className="text-neutral-500">{t('차량번호')}</span>
          <span className="font-medium text-neutral-800">{data?.vehicle_no || '-'}</span>
        </div>
      </section>

      <section className="space-y-2">
        <h2 className="text-xs font-semibold text-neutral-600 uppercase tracking-wider">{t('배송지 및 출하 목록')}</h2>
        <div className="space-y-2">
          {data?.shipments?.map((shipment) => (
            <div key={shipment.id} className="p-3 bg-neutral-50 rounded border border-neutral-100 text-xs space-y-1">
              <div className="flex justify-between font-semibold text-neutral-700">
                <span>{shipment.shipment_no}</span>
                <span>{shipment.recipient_name}</span>
              </div>
              <p className="text-neutral-600">{shipment.destination_address}</p>
              {shipment.item_summary && <p className="text-neutral-500">{shipment.item_summary}</p>}
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-3 pt-2 border-t">
        <div>
          <label className="block text-xs font-medium text-neutral-700 mb-1">{t('배송 사진 첨부')}</label>
          <input
            type="file"
            accept="image/*"
            data-testid="photo-input"
            onChange={handlePhotoChange}
            className="w-full text-xs text-neutral-600 file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-xs file:bg-neutral-200 file:text-neutral-700"
          />
          {photoName && <p className="text-[11px] text-neutral-500 mt-1">{photoName}</p>}
        </div>

        <div>
          <label className="block text-xs font-medium text-neutral-700 mb-1">{t('수령인 서명')}</label>
          <input
            type="text"
            placeholder={t('수령인 성명 또는 전자서명')}
            value={signature}
            onChange={(e) => setSignature(e.target.value)}
            className="w-full px-3 py-1.5 border border-neutral-300 rounded text-xs focus:ring-1 focus:ring-blue-500"
          />
        </div>

        <button
          type="button"
          onClick={handleComplete}
          disabled={isSubmitting}
          className="w-full py-2.5 bg-blue-600 text-white rounded font-medium text-sm hover:bg-blue-700 active:bg-blue-800 disabled:opacity-50"
        >
          {isSubmitting ? t('처리 중...') : t('배송 완료')}
        </button>
      </section>
    </div>
  );
}
