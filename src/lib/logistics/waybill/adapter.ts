import { TrackingStatus, WaybillRecord } from './waybill';
import { createSweettrackerAdapter } from './sweettrackerAdapter';

export interface TrackResult {
  status: TrackingStatus;
  manual?: boolean;
  status_text?: string;
  checked_at?: Date | string;
  raw?: unknown;
  events?: Array<{ time: string; location: string; status: string }>;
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
  tracking_provider?: unknown;
  sweettracker_api_key?: unknown;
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

  // 2. SweetTracker provider branch
  if (globalApisDoc.tracking_provider === 'sweettracker') {
    const sweetKey =
      typeof globalApisDoc.sweettracker_api_key === 'string'
        ? globalApisDoc.sweettracker_api_key.trim()
        : '';
    if (sweetKey.length === 0) {
      return manualAdapter;
    }
    return createSweettrackerAdapter(sweetKey);
  }

  // 3. Fallback to existing taekbae branch (tracking_provider undefined, 'taekbae', or other)
  const rawKey =
    typeof globalApisDoc.tracking_api_key === 'string'
      ? globalApisDoc.tracking_api_key
      : typeof globalApisDoc.apiKey === 'string'
      ? globalApisDoc.apiKey
      : '';

  if (rawKey.trim().length === 0) {
    return manualAdapter;
  }

  // 4. apiAdapter must be provided
  if (!apiAdapter) {
    return manualAdapter;
  }

  return apiAdapter;
}
