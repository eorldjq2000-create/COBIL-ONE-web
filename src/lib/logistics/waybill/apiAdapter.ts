import { fetchWithTimeout } from '@/lib/fetchWithTimeout';
import { WaybillAdapter, WaybillTrackTarget, TrackResult } from './adapter';
import { TrackingStatus } from './waybill';

export interface TaekbaeNetStatus {
  code?: string;
  label?: string;
  is_final?: boolean;
}

export interface TaekbaeNetResponse {
  status?: TaekbaeNetStatus;
  events?: Array<{
    occurred_at?: string;
    location?: string;
    status_text?: string;
    stage?: string;
  }>;
  carrier?: {
    code?: string;
    name?: string;
    detected?: boolean;
  };
  tracking_number?: string;
}

export function mapTaekbaeNetToTrackResult(json: TaekbaeNetResponse): TrackResult {
  const isFinal = Boolean(json?.status?.is_final);
  const code = (json?.status?.code || '').toLowerCase();
  const label = json?.status?.label || '';

  let status: TrackingStatus = 'UNKNOWN';

  if (isFinal && (code === 'delivered' || label.includes('완료'))) {
    status = 'DELIVERED';
  } else if (code === 'out_for_delivery' || label.includes('출발') || label.includes('배달중')) {
    status = 'OUT_FOR_DELIVERY';
  } else if (code === 'in_transit' || (Array.isArray(json?.events) && json.events.length > 0)) {
    status = 'IN_TRANSIT';
  } else if (code === 'at_pickup' || code === 'registered' || label.includes('접수') || label.includes('등록')) {
    status = 'REGISTERED';
  }

  const defaultText =
    status === 'DELIVERED'
      ? '배달완료'
      : status === 'OUT_FOR_DELIVERY'
      ? '배달출발'
      : status === 'IN_TRANSIT'
      ? '이동중'
      : status === 'REGISTERED'
      ? '접수/등록'
      : '조회미확인';

  return {
    status,
    status_text: label || defaultText,
    checked_at: new Date(),
  };
}

export function summarizeTrackingStatus(
  waybills: Array<{ status?: TrackingStatus }>
): TrackingStatus {
  if (!waybills || waybills.length === 0) return 'NONE';

  const statuses = waybills.map(w => w.status || 'REGISTERED');

  if (statuses.every(s => s === 'DELIVERED')) {
    return 'DELIVERED';
  }

  if (
    statuses.every(s => s === 'DELIVERED' || s === 'RETURNED') &&
    statuses.some(s => s === 'RETURNED')
  ) {
    return 'RETURNED';
  }

  if (statuses.every(s => s === 'UNKNOWN')) {
    return 'UNKNOWN';
  }

  if (statuses.some(s => s !== 'DELIVERED')) {
    return 'IN_TRANSIT';
  }

  return 'REGISTERED';
}

export function createTaekbaeNetAdapter(apiKey: string): WaybillAdapter {
  return {
    mode: 'api',
    async track(waybill: WaybillTrackTarget): Promise<TrackResult> {
      const rawNo = waybill.tracking_number || '';
      const cleanInvoice = String(rawNo).replace(/[^0-9a-zA-Z]/g, '');

      if (!cleanInvoice || cleanInvoice.length < 8) {
        return {
          status: 'UNKNOWN',
          status_text: '유효하지 않은 운송장 번호',
          checked_at: new Date(),
        };
      }

      let url = `https://taekbae.net/v1/tracking/${cleanInvoice}?events=full`;
      const rawCourier = waybill.carrier_code;
      if (rawCourier?.trim()) {
        url += `&carrier=${encodeURIComponent(rawCourier.trim().toLowerCase())}`;
      }

      try {
        const res = await fetchWithTimeout(
          url,
          {
            headers: {
              Authorization: `Bearer ${apiKey.trim()}`,
            },
          },
          10000
        );

        if (!res.ok) {
          return {
            status: 'UNKNOWN',
            status_text: `HTTP ${res.status}`,
            checked_at: new Date(),
          };
        }

        const json = await res.json();
        if (!json || typeof json !== 'object') {
          return {
            status: 'UNKNOWN',
            status_text: 'JSON 응답 파싱 실패',
            checked_at: new Date(),
          };
        }

        return mapTaekbaeNetToTrackResult(json as TaekbaeNetResponse);
      } catch (err: unknown) {
        const errName = err instanceof Error ? err.name : 'UnknownError';
        return {
          status: 'UNKNOWN',
          status_text: `조회 실패 (${errName})`,
          checked_at: new Date(),
        };
      }
    },
  };
}

export const apiAdapter = createTaekbaeNetAdapter('');
