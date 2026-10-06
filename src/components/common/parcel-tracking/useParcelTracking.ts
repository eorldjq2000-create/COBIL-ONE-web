import { useState } from 'react';
import { ParcelTrackingData } from '@/app/api/external-apis/tracking/route';
import { SyncStatus } from '@/lib/external-apis/apiProxy';
import { useApiClient } from '@/lib/apiClient';
import { TrackingResult } from '@/lib/scm/carriers/dhl';
import { OFFICIAL_TRACKING_URLS, ParcelTrackingModalProps } from './types';

export function useParcelTracking(props: ParcelTrackingModalProps) {
  const {
    initialInvoice = '',
    poId,
    itemId,
    company_code,
    itemName,
    quantity,
    warehouseId,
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

  const handleTrack = async () => {
    if (!invoice.trim()) return;
    setLoading(true);
    setManualMode(false);
    setManualMessage('');
    setNotConnected(false);
    setNotConnectedText('');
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
          if (tracking.status === 'NOT_CONNECTED' || json.connected === false) {
            setNotConnected(true);
            setNotConnectedText(tracking.statusText || '배송 조회가 연결되지 않았습니다.');
          } else {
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
          }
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
  };
}
