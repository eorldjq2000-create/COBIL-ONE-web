import { normalizeTrackingNo, WaybillRecord } from '@/lib/logistics/waybill/waybill';
import { CARRIERS, CarrierCode, resolveCarrier, getCarrierName } from '@/lib/logistics/waybill/carriers';

export interface WaybillFormState {
  carrier: string;
  tracking_number: string;
  boxes?: unknown;
}

export interface WaybillFormErrors {
  carrier?: string;
  tracking_number?: string;
  boxes?: string;
}

export interface WaybillPayload {
  carrier: string;
  carrier_code: CarrierCode;
  number: string;
  boxes: number;
}

export const MSG_SELECT_CARRIER = '택배사를 선택해주세요.';
export const MSG_ENTER_TRACKING_NO = '운송장 번호를 입력해주세요.';
export const MSG_INVALID_TRACKING_NO = '유효한 운송장 번호를 입력해주세요 (영숫자 8~20자).';
export const MSG_DUPLICATE_CLIENT = '이미 등록된 운송장 번호입니다.';
export const MSG_INVALID_BOXES = '박스 수는 1에서 99 사이의 정수여야 합니다.';

export function validateWaybillForm(
  form: WaybillFormState,
  existingWaybills?: Array<{ tracking_number?: string }>
): { valid: boolean; errors: WaybillFormErrors } {
  const errors: WaybillFormErrors = {};

  if (!form || typeof form.carrier !== 'string' || !form.carrier.trim()) {
    errors.carrier = MSG_SELECT_CARRIER;
  }

  const rawNo = form?.tracking_number;
  if (rawNo === undefined || rawNo === null || String(rawNo).trim() === '') {
    errors.tracking_number = MSG_ENTER_TRACKING_NO;
  } else {
    const normalized = normalizeTrackingNo(rawNo);
    if (!normalized) {
      errors.tracking_number = MSG_INVALID_TRACKING_NO;
    } else if (
      existingWaybills &&
      existingWaybills.some(w => normalizeTrackingNo(w.tracking_number) === normalized)
    ) {
      errors.tracking_number = MSG_DUPLICATE_CLIENT;
    }
  }

  const boxesVal = form?.boxes;
  if (boxesVal === undefined || boxesVal === null || boxesVal === '') {
    errors.boxes = MSG_INVALID_BOXES;
  } else if (typeof boxesVal === 'number') {
    if (!Number.isInteger(boxesVal) || boxesVal < 1 || boxesVal > 99) {
      errors.boxes = MSG_INVALID_BOXES;
    }
  } else if (typeof boxesVal === 'string') {
    const trimmed = boxesVal.trim();
    if (!/^\d+$/.test(trimmed)) {
      errors.boxes = MSG_INVALID_BOXES;
    } else {
      const num = parseInt(trimmed, 10);
      if (num < 1 || num > 99) {
        errors.boxes = MSG_INVALID_BOXES;
      }
    }
  } else {
    errors.boxes = MSG_INVALID_BOXES;
  }

  return {
    valid: Object.keys(errors).length === 0,
    errors,
  };
}

export function buildWaybillPayload(form: WaybillFormState): WaybillPayload {
  const carrier_code = resolveCarrier(form.carrier);
  const normalizedNo = normalizeTrackingNo(form.tracking_number) ?? '';
  let parsedBoxes = 1;
  if (typeof form.boxes === 'number' && Number.isInteger(form.boxes) && form.boxes >= 1 && form.boxes <= 99) {
    parsedBoxes = form.boxes;
  } else if (typeof form.boxes === 'string' && /^\d+$/.test(form.boxes.trim())) {
    parsedBoxes = parseInt(form.boxes.trim(), 10);
  }
  return {
    carrier: form.carrier?.trim() || carrier_code,
    carrier_code,
    number: normalizedNo,
    boxes: parsedBoxes,
  };
}

export function waybillErrorMessage(code: string | undefined, serverError?: string): string {
  if (code === 'DUPLICATE_TRACKING') {
    return '이미 다른 출하서에 등록된 운송장 번호입니다.';
  }
  if (code === 'INVALID_STATUS') {
    return '현재 상태에서는 운송장을 변경할 수 없습니다.';
  }
  if (code === 'LIMIT_EXCEEDED' || code === 'MAX_LIMIT_EXCEEDED') {
    return '운송장은 최대 20개까지만 등록할 수 있습니다.';
  }
  return serverError || '처리에 실패했습니다.';
}

export function getDisplayWaybills(shipment: any): WaybillRecord[] {
  if (Array.isArray(shipment?.waybills) && shipment.waybills.length > 0) {
    return shipment.waybills;
  }
  const trackingNumber = shipment?.tracking_number || shipment?.invoice_no;
  if (trackingNumber) {
    const carrierName = shipment?.carrier_name || shipment?.carrier || '';
    const carrierCode = shipment?.carrier_code || resolveCarrier(carrierName);
    return [
      {
        carrier_code: carrierCode,
        tracking_number: String(trackingNumber),
        boxes: typeof shipment?.boxes === 'number' ? shipment.boxes : 1,
        status: shipment?.tracking_status || 'REGISTERED',
      },
    ];
  }
  return [];
}

export const CARRIER_OPTIONS = CARRIERS.map(c => ({
  code: c.code,
  name: c.name,
}));

export { getCarrierName, resolveCarrier };
