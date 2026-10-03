import crypto from 'crypto';
import { db } from '@/lib/firebaseAdmin';
import { logWORMEvent } from '@/lib/audit/wormLogger';
import { toKstDateString, formatKstDate, type DateLike } from '@/lib/kst';
import { createSalesReturnError } from './returnAmounts';

export interface ReturnItemPayload {
  item_id: string;
  qty: number;
}

export interface ReturnRequestPayload {
  shipmentId: string;
  reason_code: string;
  memo?: string;
  restock: boolean;
  returned_at?: string;
  items: ReturnItemPayload[];
}

export interface ProcessSalesReturnParams {
  company_code: string; uid: string; userName: string; userRole: string; userBranch: string;
  userRank?: string; idempotencyKey: string; requestHash: string;
  payload: ReturnRequestPayload;
}

export function validateReturnDate(
  returnedAt: unknown,
  shipmentDateInput?: DateLike,
  now: Date = new Date()
): string {
  if (returnedAt === undefined || returnedAt === null || returnedAt === '') {
    return toKstDateString(now);
  }

  if (typeof returnedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(returnedAt)) {
    throw createSalesReturnError('환입일 형식이 올바르지 않습니다 (YYYY-MM-DD).', 400, 'INVALID_RETURN_DATE');
  }

  const [yStr, mStr, dStr] = returnedAt.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);

  if (m < 1 || m > 12 || d < 1 || d > 31) {
    throw createSalesReturnError('존재하지 않는 환입일입니다.', 400, 'INVALID_RETURN_DATE');
  }

  const testDate = new Date(Date.UTC(y, m - 1, d));
  if (
    testDate.getUTCFullYear() !== y ||
    testDate.getUTCMonth() !== m - 1 ||
    testDate.getUTCDate() !== d
  ) {
    throw createSalesReturnError('존재하지 않는 환입일입니다.', 400, 'INVALID_RETURN_DATE');
  }

  const todayKst = toKstDateString(now);
  if (returnedAt > todayKst) {
    throw createSalesReturnError('환입일은 미래 날짜일 수 없습니다.', 400, 'INVALID_RETURN_DATE');
  }

  if (shipmentDateInput) {
    const shipDateKst = typeof shipmentDateInput === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(shipmentDateInput)
      ? shipmentDateInput
      : formatKstDate(shipmentDateInput);
    if (shipDateKst && returnedAt < shipDateKst) {
      throw createSalesReturnError('환입일은 출하일보다 이전일 수 없습니다.', 400, 'INVALID_RETURN_DATE');
    }
  }

  return returnedAt;
}

export function computeRequestHash(p: ReturnRequestPayload): string {
  const sorted = [...p.items]
    .map((i) => ({ item_id: String(i.item_id).trim(), qty: Number(i.qty) }))
    .sort((a, b) => a.item_id.localeCompare(b.item_id));

  const obj: Record<string, unknown> = {
    shipmentId: p.shipmentId.trim(),
    items: sorted,
    reason_code: p.reason_code,
    memo: (p.memo || '').trim(),
    restock: Boolean(p.restock),
  };

  if (p.returned_at) {
    obj.returned_at = p.returned_at;
  }

  return crypto.createHash('sha256').update(JSON.stringify(obj)).digest('hex');
}

export async function logSalesReturnAudit(
  company_code: string,
  uid: string,
  returnId: string,
  returnNo: string,
  shipmentId: string,
  total: number
) {
  try {
    await logWORMEvent({
      actionType: 'CREATE',
      targetModule: 'SALES_RETURN',
      targetId: returnId,
      company_code,
      operator_uid: uid,
      changesAfter: { returnNo, shipmentId, total },
    });
    await db.collection('Companies').doc(company_code).collection('AuditOutbox').doc(returnId).delete().catch(() => {});
  } catch (e) {
    console.error('WORM audit log failed:', e);
  }
}
