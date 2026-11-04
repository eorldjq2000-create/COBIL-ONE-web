import { beforeEach, describe, expect, it } from 'vitest';
import { createHometaxMockProvider } from '@/lib/finance/taxInvoice/hometaxMockProvider';
import { collectHometaxPeriod } from './hometaxService';

describe('hometaxService', () => {
  const store = new Map<string, any>();

  const createMockDb = () => ({
    collection: (colPath: string) => ({
      doc: (docId: string) => ({
        get: async () => {
          const key = `${colPath}/${docId}`;
          const exists = store.has(key);
          return { exists, data: () => store.get(key) };
        },
        set: async (data: any, opts?: any) => {
          const key = `${colPath}/${docId}`;
          if (opts?.merge && store.has(key)) {
            store.set(key, { ...store.get(key), ...data });
          } else {
            store.set(key, data);
          }
        },
        create: async (data: any) => {
          const key = `${colPath}/${docId}`;
          if (store.has(key)) {
            const err: any = new Error('ALREADY_EXISTS');
            err.code = 6;
            throw err;
          }
          store.set(key, data);
        },
      }),
    }),
  });

  beforeEach(() => {
    store.clear();
  });

  it('collects tax invoices and saves them with deterministic buildVatDocId', async () => {
    const db = createMockDb();
    const provider = createHometaxMockProvider();

    const res = await collectHometaxPeriod({
      db,
      company_code: 'COMP-1',
      corpNum: '1234567890',
      kind: 'SALES',
      quarter: '2026Q4',
      provider,
      pollIntervalMs: 5,
    });

    expect(res.ok).toBe(true);
    if (!res.ok || res.status !== 'COMPLETED') return;

    expect(res.status).toBe('COMPLETED');
    expect(res.inserted).toBeGreaterThan(0);
    expect(res.duplicates).toBe(0);

    const savedKeys = Array.from(store.keys()).filter((k) => k.includes('VatTransactions'));
    expect(savedKeys.length).toBe(res.inserted);
  });

  it('deduplicates when same approval_no already uploaded from Excel', async () => {
    const db = createMockDb();
    const approvalNo = '20261015-41000000-88888888';

    // Excel already saved this approval_no
    store.set(`Companies/COMP-1/VatTransactions/${approvalNo}`, {
      approval_no: approvalNo,
      doc_type: 'TAX_INVOICE',
      kind: 'SALES',
      source: 'EXCEL',
    });

    const provider = createHometaxMockProvider({
      customItems: [
        {
          kind: 'SALES',
          doc_type: 'TAX_INVOICE',
          approval_no: approvalNo,
          issue_date: '2026-10-15',
          counterparty_biz_no: '1234567890',
          counterparty_name: '고객사',
          supply: 1000000,
          vat: 100000,
          source: 'POPBILL_HOMETAX',
        },
      ],
    });

    const res = await collectHometaxPeriod({
      db,
      company_code: 'COMP-1',
      corpNum: '1234567890',
      kind: 'SALES',
      quarter: '2026Q4',
      provider,
      pollIntervalMs: 5,
    });

    expect(res.ok).toBe(true);
    if (!res.ok || res.status !== 'COMPLETED') return;

    expect(res.inserted).toBe(0);
    expect(res.duplicates).toBe(1);
    expect(res.total).toBe(1);
  });

  it('handles polling timeout gracefully', async () => {
    const db = createMockDb();
    const provider = createHometaxMockProvider({
      initialJobStatus: 'RUNNING',
      stepsToComplete: 999, // Will not complete before timeout
    });

    const res = await collectHometaxPeriod({
      db,
      company_code: 'COMP-1',
      corpNum: '1234567890',
      kind: 'PURCHASE',
      quarter: '2026Q4',
      provider,
      maxPollMs: 20,
      pollIntervalMs: 5,
    });

    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.status).toBe('RUNNING');
    }
  });

  it('handles provider job failure', async () => {
    const db = createMockDb();
    const provider = createHometaxMockProvider({ failJob: true });

    const res = await collectHometaxPeriod({
      db,
      company_code: 'COMP-1',
      corpNum: '1234567890',
      kind: 'SALES',
      quarter: '2026Q4',
      provider,
      pollIntervalMs: 5,
    });

    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.status).toBe('FAILED');
    }
  });
});
