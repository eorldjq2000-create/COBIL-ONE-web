import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  mockDb: { collection: vi.fn(), batch: vi.fn() },
  mockCompanyDoc: { collection: vi.fn() },
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(() => mocks.mockDb) }));

import { POST } from './route';

describe('POST /api/trade/collections', () => {
  let batchSets: any[];
  let batchCommitCalled: boolean;

  const createReq = (payload: any) =>
    new NextRequest('http://localhost:3000/api/trade/collections', {
      method: 'POST',
      body: JSON.stringify({ payload }),
    });

  beforeEach(() => {
    vi.clearAllMocks();
    batchSets = [];
    batchCommitCalled = false;

    mocks.mockDb.collection.mockImplementation((name: string) =>
      name === 'Companies' ? { doc: vi.fn(() => mocks.mockCompanyDoc) } : {}
    );
    mocks.mockCompanyDoc.collection.mockImplementation((collName: string) => ({
      doc: vi.fn((id?: string) => ({
        id: id || `${collName}_doc_123`,
        collectionName: collName,
        get: vi.fn(async () => ({ exists: false })),
      })),
    }));
    mocks.mockDb.batch.mockReturnValue({
      set: vi.fn((ref: any, data: any, opts?: any) => { batchSets.push({ ref, data, opts }); }),
      commit: vi.fn(async () => { batchCommitCalled = true; }),
    });
  });

  it('매출 채권 입금 시 외환차익 발생 (SALES_RECEIVABLE / FX_GAIN): 103/108/907 차대 일치 및 단일 batch 커밋', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_trade', userData: { company_code: 'COMP_001', user_name: '무역담당' },
    });

    const res = await POST(createReq({
      client: 'Acme Corp', amount: 13500000, currency: 'USD', foreign_amount: 10000,
      booking_rate: 1300, settlement_rate: 1350, transaction_type: 'SALES_RECEIVABLE',
    }));
    expect(res.status).toBe(200);
    expect(batchCommitCalled).toBe(true);

    const journalSet = batchSets.find((s) => s.ref.collectionName === 'JournalEntries');
    expect(journalSet).toBeDefined();
    const entry = journalSet.data;

    expect(entry.type).toBe('MANUAL');
    expect(entry.status).toBe('DRAFT');
    expect(entry.source).toBe('FX_SETTLEMENT');
    expect(entry.total_amount).toBe(13500000);
    expect(entry.lines).toHaveLength(3);

    const line103 = entry.lines.find((l: any) => l.account_code === '103');
    const line108 = entry.lines.find((l: any) => l.account_code === '108');
    const line907 = entry.lines.find((l: any) => l.account_code === '907');
    expect(line103).toEqual(expect.objectContaining({ debit: 13500000, credit: 0 }));
    expect(line108).toEqual(expect.objectContaining({ debit: 0, credit: 13000000 }));
    expect(line907).toEqual(expect.objectContaining({ account_name: '외환차익', debit: 0, credit: 500000 }));

    const sumDebit = entry.lines.reduce((acc: number, l: any) => acc + l.debit, 0);
    const sumCredit = entry.lines.reduce((acc: number, l: any) => acc + l.credit, 0);
    expect(sumDebit).toBe(sumCredit);
    expect(sumDebit).toBe(entry.total_amount);
  });

  it('매출 채권 입금 시 외환차손 발생 (SALES_RECEIVABLE / FX_LOSS): 103/952/108 차대 일치', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_trade', userData: { company_code: 'COMP_001', user_name: '무역담당' },
    });

    const res = await POST(createReq({
      client: 'Acme Corp', amount: 13000000, currency: 'USD', foreign_amount: 10000,
      booking_rate: 1350, settlement_rate: 1300, transaction_type: 'SALES_RECEIVABLE',
    }));
    expect(res.status).toBe(200);

    const journalSet = batchSets.find((s) => s.ref.collectionName === 'JournalEntries');
    expect(journalSet).toBeDefined();
    const entry = journalSet.data;

    expect(entry.total_amount).toBe(13500000);
    expect(entry.lines).toHaveLength(3);

    const line103 = entry.lines.find((l: any) => l.account_code === '103');
    const line952 = entry.lines.find((l: any) => l.account_code === '952');
    const line108 = entry.lines.find((l: any) => l.account_code === '108');
    expect(line103.debit).toBe(13000000);
    expect(line952).toEqual(expect.objectContaining({ account_name: '외환차손', debit: 500000 }));
    expect(line108.credit).toBe(13500000);

    const sumDebit = entry.lines.reduce((acc: number, l: any) => acc + l.debit, 0);
    const sumCredit = entry.lines.reduce((acc: number, l: any) => acc + l.credit, 0);
    expect(sumDebit).toBe(sumCredit);
    expect(sumDebit).toBe(entry.total_amount);
  });

  it('매입 채무 결제 시 외환차손 발생 (PURCHASE_PAYABLE / FX_LOSS): 251/952/103 차대 일치', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_trade', userData: { company_code: 'COMP_001', user_name: '무역담당' },
    });

    const res = await POST(createReq({
      client: 'Global Supplier', amount: 13500000, currency: 'USD', foreign_amount: 10000,
      booking_rate: 1300, settlement_rate: 1350, transaction_type: 'PURCHASE_PAYABLE',
    }));
    expect(res.status).toBe(200);

    const journalSet = batchSets.find((s) => s.ref.collectionName === 'JournalEntries');
    expect(journalSet).toBeDefined();
    const entry = journalSet.data;

    expect(entry.total_amount).toBe(13500000);
    expect(entry.lines).toHaveLength(3);

    const line251 = entry.lines.find((l: any) => l.account_code === '251');
    const line952 = entry.lines.find((l: any) => l.account_code === '952');
    const line103 = entry.lines.find((l: any) => l.account_code === '103');
    expect(line251.debit).toBe(13000000);
    expect(line952.debit).toBe(500000);
    expect(line103.credit).toBe(13500000);

    const sumDebit = entry.lines.reduce((acc: number, l: any) => acc + l.debit, 0);
    const sumCredit = entry.lines.reduce((acc: number, l: any) => acc + l.credit, 0);
    expect(sumDebit).toBe(sumCredit);
    expect(sumDebit).toBe(entry.total_amount);
  });

  it('환율 변동 없음 (EVEN): 차익/차손 줄 없이 2줄 전표 발행', async () => {
    mocks.verifyUser.mockResolvedValue({
      uid: 'user_trade', userData: { company_code: 'COMP_001', user_name: '무역담당' },
    });

    const res = await POST(createReq({
      client: 'Acme Corp', amount: 13000000, currency: 'USD', foreign_amount: 10000,
      booking_rate: 1300, settlement_rate: 1300, transaction_type: 'SALES_RECEIVABLE',
    }));
    expect(res.status).toBe(200);

    const journalSet = batchSets.find((s) => s.ref.collectionName === 'JournalEntries');
    expect(journalSet).toBeDefined();
    const entry = journalSet.data;

    expect(entry.lines).toHaveLength(2);
    const line103 = entry.lines.find((l: any) => l.account_code === '103');
    const line108 = entry.lines.find((l: any) => l.account_code === '108');
    expect(line103.debit).toBe(13000000);
    expect(line108.credit).toBe(13000000);
  });
});
