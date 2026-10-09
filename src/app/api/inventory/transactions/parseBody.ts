import { NextResponse } from 'next/server';
import { parseReasonCode } from '@/lib/inventory/reasonCodes';
import { lotPlanFromBody, lotHashPart } from '@/lib/inventory/lots/wireLotOut';

export interface ParsedTransactionBody {
  company_code: string;
  listId: string;
  item: any;
  type?: string;
  validQty: number;
  memo?: string;
  newUnit?: string;
  idempotencyKey: string;
  reasonCode: string | null;
  allow_negative?: boolean;
  lots?: any;
  lotPlan?: { consumes: Array<{ lot_id: string; qty: number }>; unassigned_qty: number };
  lotHash: string;
}

export function parseTransactionBody(
  body: any,
  userProfile: any
): { errorResponse?: NextResponse; parsed?: ParsedTransactionBody } {
  // eslint-disable-next-line no-restricted-syntax -- payload body key fallback compatibility for clients sending companyCode
  const company_code = body?.company_code || body?.companyCode;
  const { listId, item, type, qty, memo, newUnit, idempotencyKey, reason_code: rawReasonCode, allow_negative, lots } = body || {};

  const reasonCode = parseReasonCode(rawReasonCode);
  if (reasonCode === 'INVALID') {
    return { errorResponse: NextResponse.json({ success: false, error: 'INVALID_REASON_CODE' }, { status: 400 }) };
  }

  if (!company_code || !listId || !item || !idempotencyKey) {
    return { errorResponse: NextResponse.json({ success: false, error: 'Missing required fields (including idempotencyKey)' }, { status: 400 }) };
  }
  if (userProfile?.company_code !== company_code) {
    return { errorResponse: NextResponse.json({ success: false, error: 'Forbidden: Company code mismatch' }, { status: 403 }) };
  }

  if (qty === undefined || qty === null || typeof qty === 'boolean') {
    return { errorResponse: NextResponse.json({ success: false, error: '수량은 1 이상의 정수여야 합니다.' }, { status: 400 }) };
  }
  const parsedQty = typeof qty === 'string' && qty.trim() === '' ? NaN : Number(qty);
  if (!Number.isInteger(parsedQty) || parsedQty < 1) {
    return { errorResponse: NextResponse.json({ success: false, error: '수량은 1 이상의 정수여야 합니다.' }, { status: 400 }) };
  }

  const lotPlan = lotPlanFromBody(lots, body);
  const lotHash = lotHashPart(lots);

  return {
    parsed: {
      company_code,
      listId,
      item,
      type,
      validQty: parsedQty,
      memo,
      newUnit,
      idempotencyKey,
      reasonCode,
      allow_negative,
      lots,
      lotPlan,
      lotHash,
    },
  };
}
