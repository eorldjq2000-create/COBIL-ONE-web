import { describe, expect, it } from 'vitest';
import { buildReturnLedger, buildSalesReturnJournal } from './clientLedger';

describe('clientLedger - buildReturnLedger & buildSalesReturnJournal', () => {
  it('buildReturnLedger는 음수 amount(-합계)와 RETURN type 원장 문서를 생성해야 한다', () => {
    const ledger = buildReturnLedger({
      returnId: 'SR_123',
      shipmentId: 'SH_456',
      salesOrderId: 'SO_789',
      clientId: 'CL_001',
      clientName: '한국공조',
      supply: 100000,
      vat: 10000,
      branchId: 'BRANCH-BUSAN',
      uid: 'user-001',
      occurredAt: '2026-10-03',
    });

    expect(ledger).not.toBeNull();
    expect(ledger?.id).toBe('RETURN_SR_123');
    expect(ledger?.data.type).toBe('RETURN');
    expect(ledger?.data.amount).toBe(-110000);
    expect(ledger?.data.supply_amount).toBe(100000);
    expect(ledger?.data.vat).toBe(10000);
    expect(ledger?.data.ref_type).toBe('SALES_RETURN');
    expect(ledger?.data.ref_id).toBe('SR_123');
    expect(ledger?.data.branch_id).toBe('BRANCH-BUSAN');
    expect(ledger?.data.shipment_id).toBe('SH_456');
  });

  it('금액이 0 이하인 반품 원장은 null을 반환해야 한다', () => {
    const ledger = buildReturnLedger({
      returnId: 'SR_ZERO',
      shipmentId: 'SH_456',
      clientId: 'CL_001',
      clientName: '한국공조',
      supply: 0,
      vat: 0,
      branchId: 'HQ',
      uid: 'user-001',
    });
    expect(ledger).toBeNull();
  });

  it('buildSalesReturnJournal은 차401·차255/대108 구조로 균형 잡힌 전표를 생성해야 한다', () => {
    const journal = buildSalesReturnJournal({
      returnId: 'SR_123',
      shipmentId: 'SH_456',
      supply: 200000,
      vat: 20000,
      status: 'POSTED',
      uid: 'user-001',
      clientId: 'CL_001',
    });

    expect(journal).not.toBeNull();
    expect(journal?.source).toBe('SALES_RETURN');
    expect(journal?.source_doc_id).toBe('SR_123');
    expect(journal?.status).toBe('POSTED');
    expect(journal?.total_amount).toBe(220000);

    const lines = journal?.lines || [];
    expect(lines).toHaveLength(3);

    const debits = lines.reduce((acc, l) => acc + l.debit, 0);
    const credits = lines.reduce((acc, l) => acc + l.credit, 0);
    expect(debits).toBe(220000);
    expect(credits).toBe(220000);

    const line401 = lines.find((l) => l.account_code === '401');
    expect(line401?.debit).toBe(200000);
    expect(line401?.credit).toBe(0);

    const line255 = lines.find((l) => l.account_code === '255');
    expect(line255?.debit).toBe(20000);
    expect(line255?.credit).toBe(0);

    const line108 = lines.find((l) => l.account_code === '108');
    expect(line108?.debit).toBe(0);
    expect(line108?.credit).toBe(220000);
  });

  it('VAT가 0원인 경우 부가세예수금 라인이 생략되고 차401/대108로 생성되어야 한다', () => {
    const journal = buildSalesReturnJournal({
      returnId: 'SR_NOVAT',
      shipmentId: 'SH_456',
      supply: 50000,
      vat: 0,
      status: 'DRAFT',
      uid: 'user-001',
    });

    expect(journal).not.toBeNull();
    const lines = journal?.lines || [];
    expect(lines).toHaveLength(2);
    expect(lines.find((l) => l.account_code === '255')).toBeUndefined();
    expect(lines.find((l) => l.account_code === '401')?.debit).toBe(50000);
    expect(lines.find((l) => l.account_code === '108')?.credit).toBe(50000);
  });
});
