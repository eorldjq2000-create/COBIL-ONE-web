import { CarrierCode, getCarrierName, resolveCarrier } from './carriers';

export type TrackingStatus =
  | 'NONE'
  | 'REGISTERED'
  | 'IN_TRANSIT'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'RETURNED'
  | 'UNKNOWN';

export interface WaybillRecord {
  carrier_code: CarrierCode;
  tracking_number: string;
  boxes: number;
  added_at?: Date | string;
  added_by?: string;
  status?: TrackingStatus;
  status_text?: string;
  checked_at?: Date | string;
}

export interface WaybillInput {
  carrier: string;
  number: string;
  boxes?: unknown;
}

export interface WaybillValidationResult {
  valid: boolean;
  carrier_code: CarrierCode;
  tracking_number: string;
  boxes: number;
  error?: string;
}

export interface PrimaryWaybillFields {
  tracking_number: string;
  carrier_name: string;
  carrier_code: CarrierCode | '';
  tracking_numbers: string[];
  tracking_status: TrackingStatus;
}

export interface LedgerTrackingView {
  label: string;
  tone: 'neutral' | 'info' | 'success' | 'warning' | 'error';
  hint: string;
  suggestDeliver?: boolean;
}

export function normalizeTrackingNo(raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;

  const str = String(raw).trim();
  if (str.length === 0) return null;

  const cleaned = str.replace(/[\s-]+/g, '');
  if (!/^[a-zA-Z0-9]+$/.test(cleaned) || cleaned.length < 8 || cleaned.length > 20) {
    return null;
  }
  return cleaned.toUpperCase();
}

export function validateWaybillInput(input: WaybillInput): WaybillValidationResult {
  if (!input || typeof input !== 'object') {
    return { valid: false, carrier_code: 'ETC', tracking_number: '', boxes: 0, error: '입력값이 올바르지 않습니다.' };
  }

  const carrier_code = resolveCarrier(input.carrier);
  const normalized = normalizeTrackingNo(input.number);
  if (!normalized) {
    return { valid: false, carrier_code, tracking_number: '', boxes: 0, error: '유효한 운송장 번호를 입력해주세요 (영숫자 8~20자).' };
  }

  let parsedBoxes = 1;
  if (input.boxes !== undefined) {
    if (typeof input.boxes !== 'number' || !Number.isInteger(input.boxes) || input.boxes < 1 || input.boxes > 99) {
      return { valid: false, carrier_code, tracking_number: normalized, boxes: 0, error: '박스 수는 1에서 99 사이의 정수여야 합니다.' };
    }
    parsedBoxes = input.boxes;
  }

  return { valid: true, carrier_code, tracking_number: normalized, boxes: parsedBoxes };
}

export function mergeWaybills(
  existing: WaybillRecord[],
  next: WaybillRecord | WaybillRecord[]
): WaybillRecord[] {
  const list = Array.isArray(existing) ? [...existing] : [];
  const incoming = Array.isArray(next) ? next : [next];

  for (const item of incoming) {
    if (!item) continue;
    const norm = normalizeTrackingNo(item.tracking_number) ?? item.tracking_number.toUpperCase();
    const isDuplicate = list.some(
      curr => (normalizeTrackingNo(curr.tracking_number) ?? curr.tracking_number.toUpperCase()) === norm
    );

    if (!isDuplicate) {
      if (list.length >= 20) {
        throw new Error('운송장은 최대 20개까지만 등록할 수 있습니다.');
      }
      list.push(item);
    }
  }

  return list;
}

export function removeWaybill(existing: WaybillRecord[], trackingNo: string): WaybillRecord[] {
  if (!Array.isArray(existing) || !trackingNo) return existing ?? [];
  const norm = normalizeTrackingNo(trackingNo) ?? trackingNo.trim().toUpperCase();
  const filtered = existing.filter(
    item => (normalizeTrackingNo(item.tracking_number) ?? item.tracking_number.toUpperCase()) !== norm
  );
  return filtered.length === existing.length ? existing : filtered;
}

export function syncPrimary(waybills: WaybillRecord[] | undefined | null): PrimaryWaybillFields {
  if (!waybills || !Array.isArray(waybills) || waybills.length === 0) {
    return { tracking_number: '', carrier_name: '', carrier_code: '', tracking_numbers: [], tracking_status: 'NONE' };
  }

  const first = waybills[0];
  const carrier_code = first.carrier_code || resolveCarrier(undefined);
  return {
    tracking_number: first.tracking_number || '',
    carrier_name: getCarrierName(carrier_code),
    carrier_code,
    tracking_numbers: waybills.map(w => w.tracking_number),
    tracking_status: first.status ?? 'REGISTERED',
  };
}

export function ledgerTrackingView(shipment: any): LedgerTrackingView {
  const tracking_number =
    shipment?.tracking_number ||
    shipment?.invoice_no ||
    (Array.isArray(shipment?.waybills) && shipment.waybills[0]?.tracking_number) || '';

  const carrier_name =
    shipment?.carrier_name ||
    shipment?.carrier ||
    (Array.isArray(shipment?.waybills) && getCarrierName(shipment.waybills[0]?.carrier_code)) || '';

  const tracking_status: TrackingStatus =
    shipment?.tracking_status ||
    (Array.isArray(shipment?.waybills) && shipment.waybills[0]?.status) ||
    (tracking_number ? 'REGISTERED' : 'NONE');

  const isDelivered = shipment?.status === 'DELIVERED';
  const waybill_count = Array.isArray(shipment?.waybills) ? shipment.waybills.length : (tracking_number ? 1 : 0);
  const baseHint = carrier_name ? `${carrier_name} ${tracking_number}` : (tracking_number || '운송장 정보 없음');
  const countSuffix = waybill_count > 1 ? ` (외 ${waybill_count - 1}건)` : '';
  const finalHint = tracking_number ? `${baseHint}${countSuffix}` : baseHint;

  if (!tracking_number && waybill_count === 0) {
    return { label: '미등록', tone: 'neutral', hint: '운송장 미등록', suggestDeliver: false };
  }
  if (tracking_status === 'DELIVERED') {
    if (isDelivered) {
      return { label: '배송완료', tone: 'success', hint: finalHint, suggestDeliver: false };
    }
    return { label: '배송완료 확인', tone: 'success', hint: `${finalHint} — 배송완료 확인됨 (출하 확정 필요)`, suggestDeliver: true };
  }
  if (tracking_status === 'OUT_FOR_DELIVERY') {
    return { label: '배송출발', tone: 'warning', hint: finalHint, suggestDeliver: false };
  }
  if (tracking_status === 'IN_TRANSIT') {
    return { label: '이동중', tone: 'info', hint: finalHint, suggestDeliver: false };
  }
  if (tracking_status === 'UNKNOWN') {
    return { label: '조회미확인', tone: 'neutral', hint: finalHint, suggestDeliver: false };
  }
  return { label: '접수/등록', tone: 'info', hint: finalHint, suggestDeliver: false };
}
