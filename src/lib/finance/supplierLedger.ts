import { toKstDateString } from '@/lib/kst';

export type SupplierPayableType = 'PURCHASE' | 'PAYMENT' | 'RETURN';
export type SupplierPayableRefType =
  | 'INBOUND' | 'PO_PAYMENT' | 'PO_PAYMENT_REVERSAL'
  | 'POST_RECEIPT_RETURN' | 'BANK_PAYMENT' | 'MANUAL' | 'OPENING' | 'VAT';

export interface SupplierPayableData {
  type: SupplierPayableType;
  amount: number;
  account_code: string;
  ref_type: SupplierPayableRefType;
  ref_id: string;
  po_id?: string | null;
  inbound_id?: string | null;
  payment_seq?: number | null;
  invoice_id?: string | null;
  journal_id?: string | null;
  supplier_id: string;
  supplier_name: string;
  branch_id: string;
  occurred_at: string;
  allocated_amount: number;
  created_by: string;
  created_at: string;
}

export type BuildPayableResult =
  | { id: string; data: SupplierPayableData }
  | { skipped: 'SUPPLIER_MISSING' };

function makePayable(p: {
  id: string; type: SupplierPayableType; amount: number; accountCode?: string;
  refType: SupplierPayableRefType; refId: string; poId?: string | null;
  inboundId?: string | null; paymentSeq?: number | null; invoiceId?: string | null;
  journalId?: string | null; supplierId?: string | null; supplierName?: string | null;
  branchId?: string | null; occurredAt?: string; uid: string;
}): BuildPayableResult {
  if (!p.supplierId || typeof p.supplierId !== 'string' || !p.supplierId.trim()) {
    return { skipped: 'SUPPLIER_MISSING' };
  }
  return {
    id: p.id,
    data: {
      type: p.type,
      amount: Math.round(p.amount),
      account_code: p.accountCode || '251',
      ref_type: p.refType,
      ref_id: p.refId,
      po_id: p.poId || null,
      inbound_id: p.inboundId || null,
      payment_seq: p.paymentSeq ?? null,
      invoice_id: p.invoiceId || null,
      journal_id: p.journalId || null,
      supplier_id: p.supplierId.trim(),
      supplier_name: (p.supplierName || '').trim(),
      branch_id: p.branchId || '',
      occurred_at: p.occurredAt || toKstDateString(),
      allocated_amount: 0,
      created_by: p.uid,
      created_at: new Date().toISOString(),
    },
  };
}

export function buildInboundPayable(p: {
  inboundId: string; poId: string; total: number; supplierId?: string | null;
  supplierName?: string | null; branchId?: string | null; journalId?: string | null;
  uid: string; occurredAt?: string;
}): BuildPayableResult {
  return makePayable({
    id: `PUR_${p.inboundId}`, type: 'PURCHASE', amount: Math.abs(p.total),
    refType: 'INBOUND', refId: p.inboundId, poId: p.poId, inboundId: p.inboundId,
    journalId: p.journalId, supplierId: p.supplierId, supplierName: p.supplierName,
    branchId: p.branchId, uid: p.uid, occurredAt: p.occurredAt,
  });
}

export function buildPaymentPayable(p: {
  poId: string; paymentSeq: number; paymentAmount: number; supplierId?: string | null;
  supplierName?: string | null; branchId?: string | null; journalId?: string | null;
  accountCode?: string; uid: string; occurredAt?: string;
}): BuildPayableResult {
  return makePayable({
    id: `PAY_${p.poId}_${p.paymentSeq}`, type: 'PAYMENT', amount: -Math.abs(p.paymentAmount),
    refType: 'PO_PAYMENT', refId: p.poId, poId: p.poId, paymentSeq: p.paymentSeq,
    accountCode: p.accountCode, journalId: p.journalId, supplierId: p.supplierId,
    supplierName: p.supplierName, branchId: p.branchId, uid: p.uid, occurredAt: p.occurredAt,
  });
}

export function buildPaymentReversalPayable(p: {
  poId: string; paymentSeq: number; reversalAmount: number; originalLedgerId: string;
  supplierId?: string | null; supplierName?: string | null; branchId?: string | null;
  journalId?: string | null; accountCode?: string; uid: string; occurredAt?: string;
}): BuildPayableResult {
  return makePayable({
    id: `PAYREV_${p.poId}_${p.paymentSeq}`, type: 'PAYMENT', amount: Math.abs(p.reversalAmount),
    refType: 'PO_PAYMENT_REVERSAL', refId: p.originalLedgerId, poId: p.poId,
    paymentSeq: p.paymentSeq, accountCode: p.accountCode, journalId: p.journalId,
    supplierId: p.supplierId, supplierName: p.supplierName, branchId: p.branchId,
    uid: p.uid, occurredAt: p.occurredAt,
  });
}

export function buildReturnPayable(p: {
  returnId: string; poId?: string | null; inboundId?: string | null; amount: number;
  supplierId?: string | null; supplierName?: string | null; branchId?: string | null;
  journalId?: string | null; uid: string; occurredAt?: string;
}): BuildPayableResult {
  return makePayable({
    id: `RET_${p.returnId}`, type: 'RETURN', amount: -Math.abs(p.amount),
    refType: 'POST_RECEIPT_RETURN', refId: p.returnId, poId: p.poId, inboundId: p.inboundId,
    journalId: p.journalId, supplierId: p.supplierId, supplierName: p.supplierName,
    branchId: p.branchId, uid: p.uid, occurredAt: p.occurredAt,
  });
}

export function buildVatPayable(p: {
  invoiceId: string; taxAmount: number; supplierId?: string | null; supplierName?: string | null;
  branchId?: string | null; journalId?: string | null; invoiceDate?: string; uid: string;
}): BuildPayableResult {
  return makePayable({
    id: `VAT_${p.invoiceId}`, type: 'PURCHASE', amount: Math.abs(p.taxAmount),
    refType: 'VAT', refId: p.invoiceId, invoiceId: p.invoiceId, journalId: p.journalId,
    supplierId: p.supplierId, supplierName: p.supplierName, branchId: p.branchId,
    occurredAt: p.invoiceDate, uid: p.uid,
  });
}

export function assertSameAccount(
  debit: { account_code?: string | null },
  credit: { account_code?: string | null }
): void {
  const dCode = debit.account_code || '251', cCode = credit.account_code || '251';
  if (dCode !== cCode) {
    const err = new Error(`반제 쌍의 계정 코드가 일치하지 않습니다: 차변(${dCode}) != 대변(${cCode})`);
    Object.assign(err, { status: 400, code: 'ACCOUNT_MISMATCH' });
    throw err;
  }
}

export function calculatePoPayableSummary(docs: Array<{ amount: number }>) {
  const net = docs.reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
  return { netPayable: Math.max(0, net), rawBalance: net };
}

export function calculatePayableBalance(docs: Array<{ amount: number }>): number {
  return docs.reduce((sum, d) => sum + (Number(d.amount) || 0), 0);
}
