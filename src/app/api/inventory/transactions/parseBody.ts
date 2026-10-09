import { NextResponse } from 'next/server';
import { parseReasonCode } from '@/lib/inventory/reasonCodes';
import { lotPlanFromBody, lotHashPart } from '@/lib/inventory/lots/wireLotOut';
import { hashInboundLots } from './inboundLots';

export interface TransactionBodyHead {
  company_code: string;
  listId: string;
  item: any;
  type?: string;
  memo?: string;
  newUnit?: string;
  idempotencyKey: string;
  reasonCode: string | null;
  allow_negative?: boolean;
  lots?: any;
  inbound_lots?: any;
  rawQty: any;
}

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
  inbound_lots?: any;
  lotPlan?: { consumes: Array<{ lot_id: string; qty: number }>; unassigned_qty: number };
  lotHash: string;
}

export function parseTransactionHead(
  body: any,
  userProfile: any
): { errorResponse?: NextResponse; head?: TransactionBodyHead } {
  // eslint-disable-next-line no-restricted-syntax -- payload body key fallback compatibility for clients sending companyCode
  const company_code = body?.company_code || body?.companyCode;
  const { listId, item, type, qty, memo, newUnit, idempotencyKey, reason_code: rawReasonCode, allow_negative, lots, inbound_lots } = body || {};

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

  return {
    head: {
      company_code,
      listId,
      item,
      type,
      memo,
      newUnit,
      idempotencyKey,
      reasonCode,
      allow_negative,
      lots,
      inbound_lots,
      rawQty: qty,
    },
  };
}

export function parseTransactionTail(
  head: TransactionBodyHead,
  rawBody?: any
): { errorResponse?: NextResponse; parsed?: ParsedTransactionBody } {
  const { rawQty, lots, inbound_lots } = head;
  if (rawQty === undefined || rawQty === null || typeof rawQty === 'boolean') {
    return { errorResponse: NextResponse.json({ success: false, error: '수량은 1 이상의 정수여야 합니다.' }, { status: 400 }) };
  }
  const parsedQty = typeof rawQty === 'string' && rawQty.trim() === '' ? NaN : Number(rawQty);
  if (!Number.isInteger(parsedQty) || parsedQty < 1) {
    return { errorResponse: NextResponse.json({ success: false, error: '수량은 1 이상의 정수여야 합니다.' }, { status: 400 }) };
  }

  const lotPlan = lotPlanFromBody(lots, rawBody);
  const lotHash = (inbound_lots ? hashInboundLots(inbound_lots) : '') + lotHashPart(lots);

  return {
    parsed: {
      company_code: head.company_code,
      listId: head.listId,
      item: head.item,
      type: head.type,
      validQty: parsedQty,
      memo: head.memo,
      newUnit: head.newUnit,
      idempotencyKey: head.idempotencyKey,
      reasonCode: head.reasonCode,
      allow_negative: head.allow_negative,
      lots,
      inbound_lots,
      lotPlan,
      lotHash,
    },
  };
}

export function parseTransactionBody(
  body: any,
  userProfile: any
): { errorResponse?: NextResponse; parsed?: ParsedTransactionBody } {
  const { errorResponse: headError, head } = parseTransactionHead(body, userProfile);
  if (headError || !head) return { errorResponse: headError };
  return parseTransactionTail(head, body);
}

