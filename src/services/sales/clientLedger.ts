import { toKstDateString } from '@/lib/kst';
import { JournalEntrySchema, assertBalanced } from '@/validators/journalEntry.schema';

export type LedgerEntryType = 'SALE' | 'COLLECTION' | 'RETURN';

export function buildSaleLedger(p: {
  shipmentId: string; salesOrderId: string; clientId: string | null; clientName: string;
  supply: number; vat: number; branchId: string; uid: string; occurredAt: string;
}) {
  const supply = Math.round(p.supply), vat = Math.round(p.vat), amount = supply + vat;
  if (amount <= 0) return null;
  return {
    id: `SALE_${p.shipmentId}`,
    data: {
      type: 'SALE' as const, client_id: p.clientId ?? null, client_name: p.clientName,
      supply_amount: supply, vat, amount, ref_type: 'SHIPMENT', ref_id: p.shipmentId,
      sales_order_id: p.salesOrderId, branch_id: p.branchId || '', occurred_at: p.occurredAt,
      created_by: p.uid, created_at: new Date().toISOString(),
    },
  };
}

export function buildReturnLedger(p: {
  returnId: string; shipmentId: string; salesOrderId?: string | null;
  clientId: string | null; clientName: string; supply: number; vat: number;
  branchId: string; uid: string; occurredAt?: string;
}) {
  const supply = Math.round(p.supply), vat = Math.round(p.vat), total = supply + vat;
  if (total <= 0) return null;
  return {
    id: `RETURN_${p.returnId}`,
    data: {
      type: 'RETURN' as const, client_id: p.clientId ?? null, client_name: p.clientName,
      supply_amount: supply, vat, amount: -total, ref_type: 'SALES_RETURN',
      ref_id: p.returnId, shipment_id: p.shipmentId, sales_order_id: p.salesOrderId ?? null,
      branch_id: p.branchId || '', occurred_at: p.occurredAt || new Date().toISOString(),
      created_by: p.uid, created_at: new Date().toISOString(),
    },
  };
}

export function buildCollectionLedger(p: {
  collectionId: string; clientId: string | null; clientName: string;
  amount: number; branchId?: string; uid: string; occurredAt: string;
}) {
  const amount = Math.round(p.amount);
  if (amount <= 0) return null;
  return {
    id: `COL_${p.collectionId}`,
    data: {
      type: 'COLLECTION' as const, client_id: p.clientId ?? null, client_name: p.clientName,
      amount: -amount, ref_type: 'COLLECTION', ref_id: p.collectionId, branch_id: p.branchId || '',
      occurred_at: p.occurredAt, created_by: p.uid, created_at: new Date().toISOString(),
    },
  };
}

export function buildSalesJournal(p: {
  shipmentId: string; supply: number; vat: number;
  status: 'DRAFT' | 'POSTED'; uid: string; clientId?: string | null; clientName?: string | null;
}) {
  const supply = Math.round(p.supply), vat = Math.round(p.vat), totalAmount = supply + vat;
  if (totalAmount <= 0) return null;

  const lines = [
    { account_code: '108', account_name: '외상매출금', debit: totalAmount, credit: 0, memo: `[매출] 출하 ${p.shipmentId} 외상매출금` },
    { account_code: '401', account_name: '상품매출', debit: 0, credit: supply, memo: `[매출] 출하 ${p.shipmentId} 상품매출` },
  ];
  if (vat > 0) {
    lines.push({ account_code: '255', account_name: '부가세예수금', debit: 0, credit: vat, memo: `[매출] 출하 ${p.shipmentId} 부가세예수금` });
  }

  const entry = {
    type: 'MANUAL' as const, date: toKstDateString(), total_amount: totalAmount,
    description: `[매출] 출하 ${p.shipmentId} 매출 전표`, source: 'SALES', source_doc_id: p.shipmentId,
    status: p.status, supply_amount: supply, tax_amount: vat, client_id: p.clientId ?? null,
    lines, created_at: new Date().toISOString(), created_by: p.uid,
  };
  JournalEntrySchema.parse(entry);
  assertBalanced(entry);
  return entry;
}

export function buildCollectionJournal(p: {
  collectionId: string; amount: number; status: 'DRAFT' | 'POSTED';
  uid: string; clientId?: string | null; method?: string | null; date?: string;
}) {
  const amount = Math.round(p.amount);
  if (amount <= 0) return null;

  const isCash = p.method === 'CASH';
  const debitCode = isCash ? '101' : '103', debitName = isCash ? '현금' : '보통예금';
  const lines = [
    { account_code: debitCode, account_name: debitName, debit: amount, credit: 0, memo: `[수금] 수금 ${p.collectionId} ${debitName}` },
    { account_code: '108', account_name: '외상매출금', debit: 0, credit: amount, memo: `[수금] 수금 ${p.collectionId} 외상매출금` },
  ];

  const entry = {
    type: 'MANUAL' as const, date: p.date ?? toKstDateString(), total_amount: amount,
    description: `[수금] 수금 ${p.collectionId} 수금 전표`, source: 'COLLECTION', source_doc_id: p.collectionId,
    status: p.status, method: p.method ?? null, client_id: p.clientId ?? null,
    lines, created_at: new Date().toISOString(), created_by: p.uid,
  };
  JournalEntrySchema.parse(entry);
  assertBalanced(entry);
  return entry;
}

export function buildSalesReturnJournal(p: {
  returnId: string; shipmentId: string; supply: number; vat: number;
  status: 'DRAFT' | 'POSTED'; uid: string; clientId?: string | null;
}) {
  const supply = Math.round(p.supply), vat = Math.round(p.vat), totalAmount = supply + vat;
  if (totalAmount <= 0) return null;

  const lines = [
    {
      account_code: '401', account_name: '상품매출', debit: supply, credit: 0,
      memo: `[반품] 반품 ${p.returnId} 상품매출`,
    },
  ];
  if (vat > 0) {
    lines.push({
      account_code: '255', account_name: '부가세예수금', debit: vat, credit: 0,
      memo: `[반품] 반품 ${p.returnId} 부가세예수금`,
    });
  }
  lines.push({
    account_code: '108', account_name: '외상매출금', debit: 0, credit: totalAmount,
    memo: `[반품] 반품 ${p.returnId} 외상매출금`,
  });

  const entry = {
    type: 'MANUAL' as const, date: toKstDateString(), total_amount: totalAmount,
    description: `[반품] 반품 ${p.returnId} 반품 전표`, source: 'SALES_RETURN',
    source_doc_id: p.returnId, status: p.status, supply_amount: supply,
    tax_amount: vat, client_id: p.clientId ?? null, lines,
    created_at: new Date().toISOString(), created_by: p.uid,
  };
  JournalEntrySchema.parse(entry);
  assertBalanced(entry);
  return entry;
}

