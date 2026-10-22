import { TradeDocError } from './tradeDocModel';
import { fetchWithTimeout } from '@/lib/fetchWithTimeout';

export interface CustomsTrackingResult {
  cargMtNo: string;
  prcsStts: string;
  vessel: string | null;
  carrier: string | null;
}

export type CustomsFetch = (url: string, init: RequestInit, timeoutMs: number) => Promise<Response>;

const CONTROL_OR_TAGS = /[\x00-\x1F\x7F]|<[^>]*>/g;

function sanitizeField(raw: string): string {
  return raw.replace(CONTROL_OR_TAGS, '').trim().slice(0, 100);
}

export async function fetchCustomsTracking(
  blNumber: string,
  deps: { fetchImpl: CustomsFetch; apiKey: string | null }
): Promise<CustomsTrackingResult> {
  const key = deps.apiKey ? deps.apiKey.trim() : '';
  if (!key) {
    throw new TradeDocError('TRACKING_UNAVAILABLE');
  }

  const url = `https://unipass.customs.go.kr:38015/openapi/service/CargPrgrSrv/getCargPrgrInfo?crkyCn=${encodeURIComponent(
    key
  )}&cargMtNo=${encodeURIComponent(blNumber)}`;

  let res: Response;
  try {
    res = await deps.fetchImpl(url, {}, 10000);
  } catch {
    throw new TradeDocError('TRACKING_UNAVAILABLE');
  }

  if (!res.ok) {
    throw new TradeDocError('TRACKING_UNAVAILABLE');
  }

  let json: any;
  try {
    json = await res.json();
  } catch {
    throw new TradeDocError('TRACKING_UNAVAILABLE');
  }

  const rawItem = json?.response?.body?.items?.item;
  const item = Array.isArray(rawItem) ? rawItem[0] : rawItem;
  if (!item || typeof item !== 'object' || Array.isArray(item)) {
    throw new TradeDocError('TRACKING_UNAVAILABLE');
  }

  if (typeof item.prcsStts !== 'string' || !item.prcsStts.trim()) {
    throw new TradeDocError('TRACKING_UNAVAILABLE');
  }

  const prcsStts = sanitizeField(item.prcsStts);
  const vessel = typeof item.shipNm === 'string' && item.shipNm.trim() ? sanitizeField(item.shipNm) : null;
  const carrier = typeof item.shcoFlcoCd === 'string' && item.shcoFlcoCd.trim() ? sanitizeField(item.shcoFlcoCd) : null;

  return { cargMtNo: blNumber, prcsStts, vessel, carrier };
}

export function createDefaultCustomsFetcher(): (blNumber: string) => Promise<CustomsTrackingResult> {
  return (blNumber: string) => {
    const apiKey = process.env.CUSTOMS_API_KEY ?? process.env.DATA_GO_KR_API_KEY ?? null;
    return fetchCustomsTracking(blNumber, { fetchImpl: fetchWithTimeout, apiKey });
  };
}
