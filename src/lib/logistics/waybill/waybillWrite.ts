import {
  WaybillRecord,
  TrackingStatus,
  PrimaryWaybillFields,
  mergeWaybills,
  removeWaybill,
  syncPrimary,
  normalizeTrackingNo,
} from './waybill';
import { CarrierCode } from './carriers';
import { getShipmentStatus } from '../shipmentStatus';

export const err = (msg: string, status: number, code?: string) =>
  Object.assign(new Error(msg), { status, code });

export const ALLOWED_WAYBILL_STATUSES = ['READY', 'SHIPPED', 'PARTIAL_SHIPPED'] as const;

export function assertWaybillStatusAllowed(shipData: any): string {
  const status = getShipmentStatus(shipData);
  if (['CANCELED', 'DELIVERED'].includes(status) || !ALLOWED_WAYBILL_STATUSES.includes(status as any)) {
    throw err(`현재 상태(${status})에서는 운송장을 변경할 수 없습니다.`, 409, 'INVALID_STATUS');
  }
  return status;
}

export async function assertNoCrossDuplicate(
  tx: any,
  shipmentsCol: any,
  trackingNumber: string,
  currentDocId: string
): Promise<void> {
  const dupQuery = shipmentsCol.where('tracking_numbers', 'array-contains', trackingNumber);
  const dupSnap = await tx.get(dupQuery);
  const other = dupSnap.docs?.find((d: any) => d.id !== currentDocId);
  if (other) {
    throw err('이미 다른 출하서에 등록된 운송장 번호입니다.', 409, 'DUPLICATE_TRACKING');
  }
}

export interface AttachInput {
  carrier_code: CarrierCode;
  tracking_number: string;
  boxes: number;
  issued_via?: string; issue_id?: string; issue_ref?: string; issue_env?: string;
}

export type PrepareAttachResult =
  | { idempotent: true; tracking_number: string; waybills: WaybillRecord[] }
  | {
      idempotent: false;
      nextWaybills: WaybillRecord[];
      primary: PrimaryWaybillFields;
      updateData: Record<string, any>;
    };

export function prepareAttachWaybill(
  shipData: any,
  input: AttachInput,
  uid: string,
  now: Date = new Date()
): PrepareAttachResult {
  const existingWaybills: WaybillRecord[] = Array.isArray(shipData?.waybills) ? shipData.waybills : [];
  const normalizedNo = normalizeTrackingNo(input.tracking_number) ?? input.tracking_number.toUpperCase();

  const isDuplicate = existingWaybills.some(
    w => (normalizeTrackingNo(w.tracking_number) ?? w.tracking_number.toUpperCase()) === normalizedNo
  );
  if (isDuplicate) {
    return { idempotent: true, tracking_number: normalizedNo, waybills: existingWaybills };
  }

  if (existingWaybills.length >= 20) {
    throw err('운송장은 최대 20개까지만 등록할 수 있습니다.', 400, 'MAX_WAYBILLS_EXCEEDED');
  }

  const newRecord: WaybillRecord & Record<string, any> = {
    carrier_code: input.carrier_code,
    tracking_number: normalizedNo,
    boxes: input.boxes,
    added_at: now,
    added_by: uid,
    status: 'REGISTERED',
    ...(input.issued_via && { issued_via: input.issued_via, issue_id: input.issue_id, issue_ref: input.issue_ref, issue_env: input.issue_env }),
  };

  const nextWaybills = mergeWaybills(existingWaybills, newRecord);
  const primary = syncPrimary(nextWaybills);

  const updateData: Record<string, any> = {
    waybills: nextWaybills,
    tracking_number: primary.tracking_number,
    carrier_name: primary.carrier_name,
    carrier_code: primary.carrier_code,
    tracking_numbers: primary.tracking_numbers,
    tracking_status: 'REGISTERED' as TrackingStatus,
    tracking_source: 'manual',
    updated_at: now,
    updated_by: uid,
  };

  return { idempotent: false, nextWaybills, primary, updateData };
}

export interface PrepareDeleteResult {
  nextWaybills: WaybillRecord[];
  primary: PrimaryWaybillFields;
  tracking_status: TrackingStatus;
  updateData: Record<string, any>;
}

export function prepareDeleteWaybill(
  shipData: any,
  rawTrackingNo: string,
  uid: string,
  now: Date = new Date()
): PrepareDeleteResult {
  const existingWaybills: WaybillRecord[] = Array.isArray(shipData?.waybills) ? shipData.waybills : [];
  const normalizedNo = normalizeTrackingNo(rawTrackingNo) ?? rawTrackingNo.trim().toUpperCase();

  const exists = existingWaybills.some(
    w => (normalizeTrackingNo(w.tracking_number) ?? w.tracking_number.toUpperCase()) === normalizedNo
  );
  if (!exists) {
    throw err('삭제할 운송장 번호를 찾을 수 없습니다.', 404, 'NOT_FOUND');
  }

  const nextWaybills = removeWaybill(existingWaybills, normalizedNo);
  const primary = syncPrimary(nextWaybills);
  const tracking_status: TrackingStatus = nextWaybills.length > 0 ? (primary.tracking_status || 'REGISTERED') : 'NONE';

  const updateData: Record<string, any> = {
    waybills: nextWaybills,
    tracking_number: primary.tracking_number,
    carrier_name: primary.carrier_name,
    carrier_code: primary.carrier_code,
    tracking_numbers: primary.tracking_numbers,
    tracking_status,
    tracking_source: 'manual',
    updated_at: now,
    updated_by: uid,
  };

  return { nextWaybills, primary, tracking_status, updateData };
}
