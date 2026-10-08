import { TrackingStatus, WaybillRecord } from './waybill';

export interface TrackResult {
  status: TrackingStatus;
  manual?: boolean;
  status_text?: string;
  checked_at?: Date | string;
  raw?: unknown;
}

export type WaybillTrackTarget =
  | WaybillRecord
  | {
      carrier_code: string;
      tracking_number: string;
    };

export interface WaybillAdapter {
  readonly mode: 'manual' | 'api';
  track(waybill: WaybillTrackTarget): Promise<TrackResult>;
}

export const manualAdapter: WaybillAdapter = {
  mode: 'manual',
  async track(_w: WaybillTrackTarget): Promise<TrackResult> {
    return {
      status: 'UNKNOWN',
      manual: true,
      status_text: '수동 관리 모드',
    };
  },
};

export interface GlobalApisConfig {
  tracking_enabled?: unknown;
  tracking_api_key?: unknown;
  apiKey?: unknown;
  [key: string]: unknown;
}

export function selectAdapter(
  globalApisDoc?: GlobalApisConfig | null,
  apiAdapter?: WaybillAdapter
): WaybillAdapter {
  if (!globalApisDoc || typeof globalApisDoc !== 'object') {
    return manualAdapter;
  }

  // 1. tracking_enabled must be boolean true (strictly)
  if (globalApisDoc.tracking_enabled !== true) {
    return manualAdapter;
  }

  // 2. Key string must be non-empty and not only whitespace
  const rawKey =
    typeof globalApisDoc.tracking_api_key === 'string'
      ? globalApisDoc.tracking_api_key
      : typeof globalApisDoc.apiKey === 'string'
      ? globalApisDoc.apiKey
      : '';

  if (rawKey.trim().length === 0) {
    return manualAdapter;
  }

  // 3. apiAdapter must be provided
  if (!apiAdapter) {
    return manualAdapter;
  }

  return apiAdapter;
}
