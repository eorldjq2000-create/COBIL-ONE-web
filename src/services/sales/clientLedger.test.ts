import { describe, expect, it } from 'vitest';
import {
  buildSaleLedger,
  buildCollectionLedger,
  buildSalesJournal,
  buildCollectionJournal,
} from './clientLedger';

describe('clientLedger service', () => {
  it('공급 10,000·부가세 1,000 → 원장 amount 11,000, 전표 차 108 11,000 / 대 401 10,000·255 1,000 균형', () => {
    const ledger = buildSaleLedger({
      shipmentId: 'SH-001',
      salesOrderId: 'SO-001',
      clientId: 'CLI-001',
      clientName: '고객사A',
      supply: 10000,
      vat: 1000,
      branchId: 'BR-01',
      uid: 'user-01',
      occurredAt: '2026-10-02',
    });

    expect(ledger).not.toBeNull();
    expect(ledger?.id).toBe('SALE_SH-001');
    expect(ledger?.data.type).toBe('SALE');
    expect(ledger?.data.client_id).toBe('CLI-001');
    expect(ledger?.data.client_name).toBe('고객사A');
    expect(ledger?.data.supply_amount).toBe(10000);
    expect(ledger?.data.vat).toBe(1000);
    expect(ledger?.data.amount).toBe(11000);
    expect(ledger?.data.ref_type).toBe('SHIPMENT');
    expect(ledger?.data.ref_id).toBe('SH-001');
    expect(ledger?.data.sales_order_id).toBe('SO-001');
    expect(ledger?.data.branch_id).toBe('BR-01');

    const journal = buildSalesJournal({
      shipmentId: 'SH-001',
      supply: 10000,
      vat: 1000,
      status: 'POSTED',
      uid: 'user-01',
      clientId: 'CLI-001',
    });

    expect(journal).not.toBeNull();
    expect(journal?.total_amount).toBe(11000);
    expect(journal?.source).toBe('SALES');
    expect(journal?.source_doc_id).toBe('SH-001');
    expect(journal?.client_id).toBe('CLI-001');
    expect(journal?.status).toBe('POSTED');

    const lines = journal?.lines || [];
    expect(lines).toHaveLength(3);

    const debit108 = lines.find((l) => l.account_code === '108');
    expect(debit108?.debit).toBe(11000);
    expect(debit108?.credit).toBe(0);

    const credit401 = lines.find((l) => l.account_code === '401');
    expect(credit401?.debit).toBe(0);
    expect(credit401?.credit).toBe(10000);

    const credit255 = lines.find((l) => l.account_code === '255');
    expect(credit255?.debit).toBe(0);
    expect(credit255?.credit).toBe(1000);

    const sumDebit = lines.reduce((acc, l) => acc + l.debit, 0);
    const sumCredit = lines.reduce((acc, l) => acc + l.credit, 0);
    expect(sumDebit).toBe(11000);
    expect(sumCredit).toBe(11000);
  });

  it('수금 5,000 → 원장 -5,000, 전표 103/108', () => {
    const ledger = buildCollectionLedger({
      collectionId: 'COL-001',
      clientId: 'CLI-001',
      clientName: '고객사A',
      amount: 5000,
      branchId: 'BR-01',
      uid: 'user-01',
      occurredAt: '2026-10-02',
    });

    expect(ledger).not.toBeNull();
    expect(ledger?.id).toBe('COL_COL-001');
    expect(ledger?.data.type).toBe('COLLECTION');
    expect(ledger?.data.amount).toBe(-5000);
    expect(ledger?.data.ref_type).toBe('COLLECTION');
    expect(ledger?.data.ref_id).toBe('COL-001');

    const journal = buildCollectionJournal({
      collectionId: 'COL-001',
      amount: 5000,
      status: 'POSTED',
      uid: 'user-01',
      clientId: 'CLI-001',
      method: 'BANK',
    });

    expect(journal).not.toBeNull();
    expect(journal?.total_amount).toBe(5000);
    expect(journal?.source).toBe('COLLECTION');
    expect(journal?.source_doc_id).toBe('COL-001');

    const lines = journal?.lines || [];
    expect(lines).toHaveLength(2);

    const line103 = lines.find((l) => l.account_code === '103');
    expect(line103?.debit).toBe(5000);
    expect(line103?.credit).toBe(0);

    const line108 = lines.find((l) => l.account_code === '108');
    expect(line108?.debit).toBe(0);
    expect(line108?.credit).toBe(5000);
  });

  it('CASH → 101 현금 계정 적용', () => {
    const journal = buildCollectionJournal({
      collectionId: 'COL-002',
      amount: 5000,
      status: 'DRAFT',
      uid: 'user-01',
      clientId: 'CLI-001',
      method: 'CASH',
    });

    expect(journal).not.toBeNull();
    expect(journal?.status).toBe('DRAFT');

    const lines = journal?.lines || [];
    const line101 = lines.find((l) => l.account_code === '101');
    expect(line101?.debit).toBe(5000);
    expect(line101?.credit).toBe(0);

    const line108 = lines.find((l) => l.account_code === '108');
    expect(line108?.credit).toBe(5000);
  });

  it('0 원 → null 반환', () => {
    expect(buildSaleLedger({
      shipmentId: 'SH-0',
      salesOrderId: 'SO-0',
      clientId: null,
      clientName: '고객',
      supply: 0,
      vat: 0,
      branchId: '',
      uid: 'u',
      occurredAt: '2026-10-02',
    })).toBeNull();

    expect(buildSalesJournal({
      shipmentId: 'SH-0',
      supply: 0,
      vat: 0,
      status: 'POSTED',
      uid: 'u',
      clientId: null,
    })).toBeNull();

    expect(buildCollectionLedger({
      collectionId: 'COL-0',
      clientId: null,
      clientName: '고객',
      amount: 0,
      uid: 'u',
      occurredAt: '2026-10-02',
    })).toBeNull();

    expect(buildCollectionJournal({
      collectionId: 'COL-0',
      amount: 0,
      status: 'POSTED',
      uid: 'u',
      clientId: null,
    })).toBeNull();
  });
});
