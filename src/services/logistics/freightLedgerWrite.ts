import { parseFreightAmount } from '@/lib/logistics/freightMoney';
import { primaryTracking } from '@/services/logistics/freightLedgerRead';
import { normalizeTrackingNo } from '@/lib/logistics/waybill/waybill';
import { docBranchUid } from '@/lib/branch/docBranch';
import { canSeeDoc } from '@/lib/branch/branchScope';
import { readBranchSwitch } from '@/lib/branch/serverScope';
import { toEpochMs } from '@/lib/subscription/trialRule';
import { settleMonthOfDate } from '@/lib/logistics/freightMonth';

const err = (msg: string, status: number, code?: string) =>
  Object.assign(new Error(msg), { status, code });

const COST_ID_REGEX = /^(SHEET|PARCEL)_[A-Za-z0-9_-]{1,64}$/;
const SHIPMENT_ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;
const ALLOWED_COST_KEYS = new Set(['amount', 'billed_amount', 'confirmed', 'memo']);

export function buildParcelCostDoc(
  shipmentId: string,
  shipment: Record<string, any>,
  p: {
    amount: number | null; billed_amount: number | null; confirmed: boolean;
    confirmed_by: string | null; confirmed_at: Date | null; settle_month: string;
    actor: { uid: string; userData: any }; now: Date;
  }
): Record<string, any> {
  const tracking = primaryTracking(shipment);
  const carrier = shipment.carrier_name ? String(shipment.carrier_name) : '';
  return {
    type: 'PARCEL',
    vendor_name: carrier.length > 0 ? carrier : null,
    sheet_id: null,
    shipment_id: shipmentId,
    carrier_name: carrier,
    tracking_number: tracking,
    tracking_norm: normalizeTrackingNo(tracking) ?? null,
    amount: p.amount,
    billed_amount: p.billed_amount,
    confirmed: p.confirmed === true,
    confirmed_by: p.confirmed_by ?? null,
    confirmed_at: p.confirmed_at ?? null,
    settle_month: p.settle_month,
    memo: '',
    branch_uid: docBranchUid({ actor: p.actor.userData, source: shipment }) ?? null,
    updated_at: p.now,
    updated_by: p.actor.uid,
  };
}

export async function updateFreightCost(
  db: any, cc: string, costId: unknown, input: unknown,
  actor: { uid: string; userData: any }, deps?: { now?: Date }
) {
  if (typeof costId !== 'string' || !COST_ID_REGEX.test(costId)) {
    throw err('운임 문서 ID가 올바르지 않습니다.', 400, 'INVALID_ID');
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw err('입력 형식이 올바르지 않습니다.', 400, 'INVALID_BODY');
  }
  if (Object.prototype.hasOwnProperty.call(input, '__proto__')) {
    throw err('알 수 없는 필드입니다.', 400, 'UNKNOWN_FIELD');
  }
  const keys = Object.keys(input);
  for (const k of keys) {
    if (!ALLOWED_COST_KEYS.has(k)) throw err('알 수 없는 필드입니다.', 400, 'UNKNOWN_FIELD');
  }
  if (keys.length === 0) throw err('변경할 필드가 없습니다.', 400, 'NO_CHANGES');

  const patch: Record<string, any> = {};
  if ('amount' in input) {
    const res = parseFreightAmount((input as any).amount);
    if (!res.ok) throw err('금액이 올바르지 않습니다.', 400, 'AMOUNT_INVALID');
    patch.amount = res.value;
  }
  if ('billed_amount' in input) {
    const res = parseFreightAmount((input as any).billed_amount);
    if (!res.ok) throw err('청구 금액이 올바르지 않습니다.', 400, 'AMOUNT_INVALID');
    patch.billed_amount = res.value;
  }
  if ('confirmed' in input) {
    const c = (input as any).confirmed;
    if (typeof c !== 'boolean') throw err('확인 상태가 올바르지 않습니다.', 400, 'CONFIRMED_INVALID');
    patch.confirmed = c;
  }
  if ('memo' in input) {
    const m = (input as any).memo;
    if (typeof m !== 'string') throw err('메모 형식이 올바르지 않습니다.', 400, 'MEMO_INVALID');
    const trimmed = m.trim();
    if (trimmed.length > 200) throw err('메모는 200자 이하이어야 합니다.', 400, 'MEMO_INVALID');
    patch.memo = trimmed;
  }

  const now = deps?.now ?? new Date();
  const switchOn = await readBranchSwitch(db, cc);

  return await db.runTransaction(async (tx: any) => {
    const costRef = db.collection('Companies').doc(cc).collection('FreightCosts').doc(costId);
    const costSnap = await tx.get(costRef);
    if (!costSnap.exists) throw err('운임 문서를 찾을 수 없습니다.', 404, 'COST_NOT_FOUND');
    const costData = costSnap.data();
    if (!canSeeDoc(actor.userData, switchOn, costData, actor.uid)) {
      throw err('운임 문서를 찾을 수 없습니다.', 404, 'COST_NOT_FOUND');
    }

    const closeRef = db.collection('Companies').doc(cc).collection('FreightMonthCloses').doc(costData.settle_month);
    const closeSnap = await tx.get(closeRef);
    if (closeSnap.exists) throw err('해당 월의 운임이 이미 마감되었습니다.', 409, 'MONTH_CLOSED');

    const updateData: Record<string, any> = { ...patch, updated_at: now, updated_by: actor.uid };
    if ('confirmed' in patch) {
      if (patch.confirmed === true) {
        if (costData.confirmed !== true) {
          updateData.confirmed_by = actor.uid;
          updateData.confirmed_at = now;
        }
      } else {
        updateData.confirmed_by = null;
        updateData.confirmed_at = null;
      }
    }
    tx.update(costRef, updateData);

    return {
      ok: true,
      id: costId,
      amount: 'amount' in updateData ? updateData.amount : (typeof costData.amount === 'number' ? costData.amount : null),
      billed_amount: 'billed_amount' in updateData ? updateData.billed_amount : (typeof costData.billed_amount === 'number' ? costData.billed_amount : null),
      confirmed: 'confirmed' in updateData ? updateData.confirmed : (costData.confirmed === true),
      memo: 'memo' in updateData ? updateData.memo : (costData.memo ?? ''),
    };
  });
}

export async function putParcelFreight(
  db: any, cc: string, shipmentId: unknown, input: unknown,
  actor: { uid: string; userData: any }, deps?: { now?: Date }
) {
  if (typeof shipmentId !== 'string' || !SHIPMENT_ID_REGEX.test(shipmentId)) {
    throw err('출하 문서 ID가 올바르지 않습니다.', 400, 'INVALID_ID');
  }
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    throw err('입력 형식이 올바르지 않습니다.', 400, 'INVALID_BODY');
  }
  if (Object.prototype.hasOwnProperty.call(input, '__proto__')) {
    throw err('알 수 없는 필드입니다.', 400, 'UNKNOWN_FIELD');
  }
  const keys = Object.keys(input);
  for (const k of keys) {
    if (k !== 'amount') throw err('알 수 없는 필드입니다.', 400, 'UNKNOWN_FIELD');
  }
  if (!keys.includes('amount')) throw err('변경할 필드가 없습니다.', 400, 'NO_CHANGES');

  const parsed = parseFreightAmount((input as any).amount);
  if (!parsed.ok) throw err('금액이 올바르지 않습니다.', 400, 'AMOUNT_INVALID');

  const now = deps?.now ?? new Date();
  const switchOn = await readBranchSwitch(db, cc);

  return await db.runTransaction(async (tx: any) => {
    const shipRef = db.collection('Companies').doc(cc).collection('Shipments').doc(shipmentId);
    const shipSnap = await tx.get(shipRef);
    if (!shipSnap.exists) throw err('출하 문서를 찾을 수 없습니다.', 404, 'SHIPMENT_NOT_FOUND');
    const shipData = shipSnap.data();
    if (!canSeeDoc(actor.userData, switchOn, shipData, actor.uid)) {
      throw err('출하 문서를 찾을 수 없습니다.', 404, 'SHIPMENT_NOT_FOUND');
    }

    if (!shipData.shipped_at) throw err('출하되지 않은 건입니다.', 409, 'NOT_SHIPPED');
    const tracking = primaryTracking(shipData);
    if (!tracking) throw err('운송장 번호가 없습니다.', 409, 'NO_TRACKING');

    const shippedEpoch = toEpochMs(shipData.shipped_at) ?? 0;
    const settleMonth = settleMonthOfDate(new Date(shippedEpoch));

    const costRef = db.collection('Companies').doc(cc).collection('FreightCosts').doc(`PARCEL_${shipmentId}`);
    const costSnap = await tx.get(costRef);

    const closeRef = db.collection('Companies').doc(cc).collection('FreightMonthCloses').doc(settleMonth);
    const closeSnap = await tx.get(closeRef);
    if (closeSnap.exists) throw err('해당 월의 운임이 이미 마감되었습니다.', 409, 'MONTH_CLOSED');

    if (!costSnap.exists) {
      const docData = buildParcelCostDoc(shipmentId, shipData, {
        amount: parsed.value, billed_amount: null, confirmed: false,
        confirmed_by: null, confirmed_at: null, settle_month: settleMonth,
        actor, now,
      });
      tx.create(costRef, docData);
    } else {
      tx.update(costRef, { amount: parsed.value, updated_at: now, updated_by: actor.uid });
    }

    return { ok: true, id: `PARCEL_${shipmentId}`, amount: parsed.value };
  });
}
