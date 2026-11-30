import { useState, useEffect } from 'react';
import type { ParcelTrackingData } from '@/app/api/external-apis/tracking/route';
import type { SyncStatus } from '@/lib/external-apis/apiProxy';
import { useApiClient } from '@/lib/apiClient';
import { v2Fetch } from '@/lib/v2/client';
import { toast } from 'sonner';
import { OFFICIAL_TRACKING_URLS, ParcelTrackingModalProps } from './types';

export function useParcelTracking(props: ParcelTrackingModalProps) {
  const {
    initialInvoice = '',
    poId,
    itemId,
    company_code,
  } = props;

  const apiFetch = useApiClient();
  const [invoice, setInvoice] = useState(initialInvoice);
  const [courier, setCourier] = useState('cjlogistics');
  const [loading, setLoading] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [manualMode, setManualMode] = useState(false);
  const [manualMessage, setManualMessage] = useState('');
  const [notConnected, setNotConnected] = useState(false);
  const [notConnectedText, setNotConnectedText] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [data, setData] = useState<ParcelTrackingData | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('SYNCED');
  const [carrierList, setCarrierList] = useState<{ id?: string; code: string; status?: string }[]>([]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiFetch('/api/v2/r/carriers');
        if (res.ok) {
          const json = await res.json();
          if (active && Array.isArray(json.rows)) {
            setCarrierList(json.rows);
          }
        }
      } catch (err) {
        // Fallback for offline / network errors
      }
    })();
    return () => {
      active = false;
    };
  }, [apiFetch]);

  const handleTrack = async () => {
    if (!invoice.trim()) return;
    setLoading(true);
    setManualMode(false);
    setManualMessage('');
    setNotConnected(false);
    setNotConnectedText('');
    setData(null);

    try {
      const queryParams = new URLSearchParams({
        code: courier.toLowerCase(),
      });
      await apiFetch(`/api/v2/r/carriers?${queryParams.toString()}`);

      // v2 external-apis 부재: 공식 택배사 웹사이트 안내 화면으로 fallback
      setManualMode(true);
      setManualMessage(
        courier === 'dhl' || courier === 'fedex'
          ? '관리자가 DHL/FedEx API를 연결하면 여기서 바로 실시간 조회할 수 있습니다. 지금은 공식 조회 페이지에서 확인해 주세요.'
          : '관리자가 배송조회 API를 연결하면 여기서 바로 실시간 조회할 수 있습니다. 지금은 아래 링크로 직접 확인해 주세요.'
      );
    } catch {
      setSyncStatus('MOCK_ACTIVE');
      setManualMode(true);
      setManualMessage('배송 정보 조회를 일시적으로 완료할 수 없습니다. 공식 조회 사이트를 이용해 주세요.');
    } finally {
      setLoading(false);
    }
  };

  const handleManualConfirm = async () => {
    if (!poId || !itemId || !company_code) return;
    setConfirming(true);
    try {
      const q = props.warehouseId ? `?warehouse_id=${encodeURIComponent(props.warehouseId)}&limit=1` : '?limit=1';
      const locRes = await v2Fetch<{ rows?: Array<{ id: string }> }>(`/api/v2/r/stock-locations${q}`);
      const locId = locRes?.rows?.[0]?.id;
      if (!locId) {
        toast.error('입고 가능한 창고 위치를 찾을 수 없습니다.');
        return;
      }
      await v2Fetch('/api/v2/stock-receipts', {
        method: 'POST',
        body: JSON.stringify({
          purchase_order_id: poId,
          item_id: itemId,
          to_location_id: locId,
          quantity: Number(props.quantity) || 1,
        }),
      });
      setConfirmed(true);
      toast.success('입고 수령이 서버에 반영되었습니다.');
    } catch (err: unknown) {
      setConfirmed(false);
      toast.error(err instanceof Error ? err.message : '입고 수령 처리에 실패했습니다.');
    } finally {
      setConfirming(false);
    }
  };

  const openOfficialSite = () => {
    const getUrl = OFFICIAL_TRACKING_URLS[courier];
    const url = getUrl
      ? getUrl(invoice.trim())
      : `https://www.google.com/search?q=${encodeURIComponent(courier + ' ' + invoice)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
  };

  const hasConfirmProps = Boolean(poId && itemId && company_code);

  return {
    invoice,
    setInvoice,
    courier,
    setCourier,
    loading,
    confirming,
    manualMode,
    manualMessage,
    notConnected,
    notConnectedText,
    confirmed,
    data,
    syncStatus,
    hasConfirmProps,
    handleTrack,
    handleManualConfirm,
    openOfficialSite,
    carrierList,
  };
}
