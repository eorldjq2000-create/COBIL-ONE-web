import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(),
  checkWritePermission: vi.fn(),
  checkModuleEntitlement: vi.fn(),
  getPostingMode: vi.fn(),
  mockDb: { collection: vi.fn(), runTransaction: vi.fn() },
  mockCompanyDoc: { collection: vi.fn() },
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(() => mocks.mockDb) }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/finance/postingMode', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/finance/postingMode')>();
  return {
    ...actual,
    getPostingMode: mocks.getPostingMode,
  };
});
vi.mock('firebase-admin/firestore', () => ({
  FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') },
}));

import { POST } from './route';

describe('POST /api/trade/collections - Ledger & Journal', () => {
  let txSets: Array<{ ref: any; data: any; opts?: any }>;

  const createReq = (payload: any) =>
    new NextRequest('http://localhost:3000/api/trade/collections', {
      method: 'POST',
      body: JSON.stringify({ payload }),
    });

  beforeEach(() => {
    vi.clearAllMocks();
    txSets = [];

    mocks.verifyUser.mockResolvedValue({
      uid: 'user_fin',
      userData: {
        company_code: 'COMP_001',
        role: 'member',
        rank: '과장',
        branch: 'HQ',
        user_name: '재무담당',
      },
    });
    mocks.checkWritePermission.mockResolvedValue(true);
    mocks.getPostingMode.mockResolvedValue('IMMEDIATE');
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });

    mocks.mockDb.collection.mockImplementation((n: string) =>
      n === 'Companies' ? { doc: vi.fn(() => mocks.mockCompanyDoc) } : {}
    );
    mocks.mockCompanyDoc.collection.mockImplementation((c: string) => ({
      doc: vi.fn((id?: string) => ({
        id: id || `${c}_doc_123`,
        collectionName: c,
      })),
    }));
    mocks.mockDb.runTransaction.mockImplementation(async (cb: (t: any) => Promise<any>) =>
      cb({
        get: vi.fn(async () => ({ exists: false, data: () => undefined })),
        set: vi.fn((ref: any, data: any, opts?: any) => {
          txSets.push({ ref, data, opts });
        }),
      })
    );
  });

  it('원화 + 회계 구독 → 원장·전표(103/108)', async () => {
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });

    const res = await POST(
      createReq({
        client: 'Acme Corp',
        client_id: 'CLI-ACME-01',
        amount: 50000,
        date: '2026-10-02',
        method: 'BANK',
      })
    );

    expect(res.status).toBe(200);

    const ledgerWrite = txSets.find((s) => s.ref.collectionName === 'clientReceivables');
    expect(ledgerWrite).toBeDefined();
    expect(ledgerWrite?.data.type).toBe('COLLECTION');
    expect(ledgerWrite?.data.client_id).toBe('CLI-ACME-01');
    expect(ledgerWrite?.data.client_name).toBe('Acme Corp');
    expect(ledgerWrite?.data.amount).toBe(-50000);
    expect(ledgerWrite?.data.ref_type).toBe('COLLECTION');

    const journalWrite = txSets.find((s) => s.ref.collectionName === 'JournalEntries');
    expect(journalWrite).toBeDefined();
    expect(journalWrite?.data.source).toBe('COLLECTION');
    expect(journalWrite?.data.total_amount).toBe(50000);

    const lines = journalWrite?.data.lines || [];
    expect(lines).toHaveLength(2);
    expect(lines.find((l: any) => l.account_code === '103')?.debit).toBe(50000);
    expect(lines.find((l: any) => l.account_code === '108')?.credit).toBe(50000);
  });

  it('미구독 → 원장만', async () => {
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: false });

    const res = await POST(
      createReq({
        client: 'Acme Corp',
        client_id: 'CLI-ACME-02',
        amount: 30000,
        date: '2026-10-02',
        method: 'CASH',
      })
    );

    expect(res.status).toBe(200);

    const ledgerWrite = txSets.find((s) => s.ref.collectionName === 'clientReceivables');
    expect(ledgerWrite).toBeDefined();
    expect(ledgerWrite?.data.type).toBe('COLLECTION');
    expect(ledgerWrite?.data.amount).toBe(-30000);

    const journalWrite = txSets.find((s) => s.ref.collectionName === 'JournalEntries');
    expect(journalWrite).toBeUndefined();
  });

  it('외화 → 기존 FX 전표 1개 그대로 + 원장 1', async () => {
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: true });

    const res = await POST(
      createReq({
        client: 'Global Buyer Inc',
        client_id: 'CLI-FX-01',
        amount: 1300000,
        foreign_amount: 1000,
        booking_rate: 1200,
        settlement_rate: 1300,
        currency: 'USD',
        transaction_type: 'SALES_RECEIVABLE',
      })
    );

    expect(res.status).toBe(200);

    const ledgerWrite = txSets.find((s) => s.ref.collectionName === 'clientReceivables');
    expect(ledgerWrite).toBeDefined();
    expect(ledgerWrite?.data.type).toBe('COLLECTION');
    expect(ledgerWrite?.data.amount).toBe(-1300000);

    const journalWrites = txSets.filter((s) => s.ref.collectionName === 'JournalEntries');
    expect(journalWrites).toHaveLength(1);
    expect(journalWrites[0].data.source).toBe('FX_SETTLEMENT');
    expect(journalWrites[0].data.currency).toBe('USD');

    const lines = journalWrites[0].data.lines || [];
    expect(lines.find((l: any) => l.account_code === '103')?.debit).toBe(1300000);
    expect(lines.find((l: any) => l.account_code === '108')?.credit).toBe(1200000);
    expect(lines.find((l: any) => l.account_code === '907')?.credit).toBe(100000);
  });
});
