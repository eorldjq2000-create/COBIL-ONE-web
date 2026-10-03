import { describe, expect, it } from 'vitest';
import {
  buildInboundPayable,
  buildPaymentPayable,
  buildPaymentReversalPayable,
  buildReturnPayable,
  buildVatPayable,
  assertSameAccount,
  calculatePoPayableSummary,
  calculatePayableBalance,
} from './supplierLedger';

describe('supplierLedger unit tests', () => {
  const uid = 'user-1';

  it('buildInboundPayable creates positive PUR_ document with account_code 251', () => {
    const res = buildInboundPayable({
      inboundId: 'inb-1',
      poId: 'po-1',
      total: 100000,
      supplierId: 'sup-1',
      supplierName: '공급사A',
      uid,
    });
    expect(res).toHaveProperty('data');
    if ('data' in res) {
      expect(res.id).toBe('PUR_inb-1');
      expect(res.data.type).toBe('PURCHASE');
      expect(res.data.amount).toBe(100000);
      expect(res.data.account_code).toBe('251');
      expect(res.data.ref_type).toBe('INBOUND');
      expect(res.data.supplier_id).toBe('sup-1');
    }
  });

  it('buildInboundPayable returns SUPPLIER_MISSING if supplierId is omitted (#16)', () => {
    const res = buildInboundPayable({
      inboundId: 'inb-2',
      poId: 'po-2',
      total: 50000,
      supplierId: null,
      uid,
    });
    expect(res).toEqual({ skipped: 'SUPPLIER_MISSING' });
  });

  it('buildPaymentPayable creates negative PAY_ document', () => {
    const res = buildPaymentPayable({
      poId: 'po-1',
      paymentSeq: 1,
      paymentAmount: 40000,
      supplierId: 'sup-1',
      uid,
    });
    expect(res).toHaveProperty('data');
    if ('data' in res) {
      expect(res.id).toBe('PAY_po-1_1');
      expect(res.data.type).toBe('PAYMENT');
      expect(res.data.amount).toBe(-40000);
      expect(res.data.account_code).toBe('251');
      expect(res.data.payment_seq).toBe(1);
    }
  });

  it('buildPaymentReversalPayable creates positive PAYREV_ document', () => {
    const res = buildPaymentReversalPayable({
      poId: 'po-1',
      paymentSeq: 1,
      reversalAmount: 40000,
      originalLedgerId: 'PAY_po-1_1',
      supplierId: 'sup-1',
      uid,
    });
    expect(res).toHaveProperty('data');
    if ('data' in res) {
      expect(res.id).toBe('PAYREV_po-1_1');
      expect(res.data.type).toBe('PAYMENT');
      expect(res.data.amount).toBe(40000);
      expect(res.data.ref_type).toBe('PO_PAYMENT_REVERSAL');
    }
  });

  it('buildReturnPayable creates negative RET_ document', () => {
    const res = buildReturnPayable({
      returnId: 'ret-1',
      poId: 'po-1',
      amount: 15000,
      supplierId: 'sup-1',
      uid,
    });
    expect(res).toHaveProperty('data');
    if ('data' in res) {
      expect(res.id).toBe('RET_ret-1');
      expect(res.data.type).toBe('RETURN');
      expect(res.data.amount).toBe(-15000);
      expect(res.data.ref_type).toBe('POST_RECEIPT_RETURN');
    }
  });

  it('buildVatPayable creates positive VAT_ document with 251', () => {
    const res = buildVatPayable({
      invoiceId: 'inv-1',
      taxAmount: 10000,
      supplierId: 'sup-1',
      uid,
    });
    expect(res).toHaveProperty('data');
    if ('data' in res) {
      expect(res.id).toBe('VAT_inv-1');
      expect(res.data.type).toBe('PURCHASE');
      expect(res.data.amount).toBe(10000);
      expect(res.data.account_code).toBe('251');
      expect(res.data.ref_type).toBe('VAT');
    }
  });

  it('assertSameAccount validates matching codes and rejects mismatches (#9)', () => {
    expect(() => assertSameAccount({ account_code: '251' }, { account_code: '251' })).not.toThrow();
    expect(() => assertSameAccount({}, {})).not.toThrow(); // defaults to 251

    expect(() =>
      assertSameAccount({ account_code: '251' }, { account_code: '253' })
    ).toThrowError(/계정 코드가 일치하지 않습니다/);
  });

  it('calculatePoPayableSummary and calculatePayableBalance sum properly', () => {
    const docs = [
      { amount: 100000 }, // Inbound
      { amount: -60000 }, // Payment 1
      { amount: 60000 },  // Reversal 1
      { amount: -40000 }, // Payment 2
      { amount: -20000 }, // Return
    ];
    const summary = calculatePoPayableSummary(docs);
    expect(summary.netPayable).toBe(40000);
    expect(summary.rawBalance).toBe(40000);
    expect(calculatePayableBalance(docs)).toBe(40000);
  });
});
