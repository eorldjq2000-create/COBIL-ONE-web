import { getPoPrice } from './qualityHelpers';
import { toKstDateString } from '@/lib/kst';
import { JournalEntrySchema, assertBalanced } from '@/validators/journalEntry.schema';

export interface PurchaseJournalItemInput {
  item_id: string;
  good_qty: number;
  item_name?: string;
  [key: string]: any;
}

export interface PurchaseJournalLine {
  item_id: string;
  item_name: string;
  qty: number;
  unit_price: number;
  amount: number;
}

export type PreparePurchaseJournalResult =
  | { lines: PurchaseJournalLine[]; total: number }
  | { skipped: 'NO_UNIT_PRICE'; missing: string[] }
  | { skipped: 'NO_GOOD_QTY' };

export function preparePurchaseJournal({
  poItemsSnap,
  poData,
  items,
}: {
  poItemsSnap: any;
  poData: any;
  items: PurchaseJournalItemInput[];
}): PreparePurchaseJournalResult {
  const eligibleItems = (items || []).filter((it) => typeof it?.good_qty === 'number' && it.good_qty > 0);
  if (eligibleItems.length === 0) {
    return { skipped: 'NO_GOOD_QTY' };
  }

  const missing: string[] = [];
  const lines: PurchaseJournalLine[] = [];

  for (const it of eligibleItems) {
    const { itemName, unitPrice } = getPoPrice(poItemsSnap, poData, it.item_id);
    if (unitPrice == null) {
      missing.push(it.item_id);
    } else {
      const finalName = it.item_name || itemName || it.item_id;
      const amount = Math.round(it.good_qty * unitPrice);
      lines.push({
        item_id: it.item_id,
        item_name: finalName,
        qty: it.good_qty,
        unit_price: unitPrice,
        amount,
      });
    }
  }

  if (missing.length > 0) {
    return { skipped: 'NO_UNIT_PRICE', missing };
  }

  const total = lines.reduce((acc, l) => acc + l.amount, 0);
  if (total <= 0) {
    return { skipped: 'NO_GOOD_QTY' };
  }

  return { lines, total };
}

export function recordPurchaseJournal(
  ref: any,
  tx: any,
  params: {
    uid: string;
    poId: string;
    inboundId: string;
    total: number;
    status: 'DRAFT' | 'POSTED';
    supplierId?: string;
    branchUid?: string;
  }
) {
  const data = {
    type: 'MANUAL' as const,
    date: toKstDateString(),
    total_amount: params.total,
    description: `[매입] 발주 ${params.poId} 입고 검수`,
    source: 'PURCHASE',
    source_doc_id: params.poId,
    inbound_id: params.inboundId,
    status: params.status,
    lines: [
      { account_code: '146', account_name: '상품', debit: params.total, credit: 0, memo: `[매입] 발주 ${params.poId} 상품` },
      { account_code: '251', account_name: '외상매입금', debit: 0, credit: params.total, memo: `[매입] 발주 ${params.poId} 외상매입금` },
    ],
    created_at: new Date().toISOString(),
    created_by: params.uid,
    ...(params.supplierId ? { supplier_id: params.supplierId } : {}),
  };
  JournalEntrySchema.parse(data);
  assertBalanced(data);
  const finalData = {
    ...data,
    ...(params.branchUid ? { branch_uid: params.branchUid } : {}),
  };
  tx.set(ref, finalData);
}

export function buildPurchasePaymentJournal(params: {
  uid: string;
  poId: string;
  total: number;
  status: 'DRAFT' | 'POSTED';
  supplierId?: string;
  branchUid?: string;
}) {
  const roundedTotal = Math.round(params.total);
  const data = {
    type: 'MANUAL' as const,
    date: toKstDateString(),
    total_amount: roundedTotal,
    description: `[지급] 발주 ${params.poId} 대금 지급`,
    source: 'PURCHASE_PAYMENT',
    source_doc_id: params.poId,
    status: params.status,
    lines: [
      {
        account_code: '251',
        account_name: '외상매입금',
        debit: roundedTotal,
        credit: 0,
        memo: `[지급] 발주 ${params.poId} 외상매입금`,
      },
      {
        account_code: '103',
        account_name: '보통예금',
        debit: 0,
        credit: roundedTotal,
        memo: `[지급] 발주 ${params.poId} 보통예금`,
      },
    ],
    created_at: new Date().toISOString(),
    created_by: params.uid,
    ...(params.supplierId ? { supplier_id: params.supplierId } : {}),
  };
  JournalEntrySchema.parse(data);
  assertBalanced(data);
  return {
    ...data,
    ...(params.branchUid ? { branch_uid: params.branchUid } : {}),
  };
}

