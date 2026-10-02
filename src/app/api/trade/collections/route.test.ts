import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mocks = vi.hoisted(() => ({
  verifyUser: vi.fn(), checkWritePermission: vi.fn(), checkModuleEntitlement: vi.fn(),
  mockDb: { collection: vi.fn(), runTransaction: vi.fn() }, mockCompanyDoc: { collection: vi.fn() },
}));

vi.mock('@/lib/api-auth', () => ({ verifyUser: mocks.verifyUser }));
vi.mock('@/utils/permissions', () => ({ checkWritePermission: mocks.checkWritePermission }));
vi.mock('@/lib/moduleEntitlement', () => ({ checkModuleEntitlement: mocks.checkModuleEntitlement }));
vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: vi.fn(() => mocks.mockDb) }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: vi.fn(() => 'server-timestamp') } }));

import { POST } from './route';

describe('POST /api/trade/collections', () => {
  let txSets: any[];
  let txCalled: boolean;
  let hasWritten: boolean;
  let existingReceivable: any;

  const createReq = (payload: any) =>
    new NextRequest('http://localhost:3000/api/trade/collections', {
      method: 'POST',
      body: JSON.stringify({ payload }),
    });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.checkModuleEntitlement.mockResolvedValue({ allowed: false });
    txSets = [];
    txCalled = false;
    hasWritten = false;
    existingReceivable = null;

    mocks.checkWritePermission.mockResolvedValue(true);

    mocks.mockDb.collection.mockImplementation((n: string) => n === 'Companies' ? { doc: vi.fn(() => mocks.mockCompanyDoc) } : {});
    mocks.mockCompanyDoc.collection.mockImplementation((c: string) => ({
      doc: vi.fn((id?: string) => ({ id: id || `${c}_doc_123`, collectionName: c })),
    }));
    mocks.mockDb.runTransaction.mockImplementation(async (cb: (t: any) => Promise<any>) => {
      txCalled = true;
      return cb({
        get: vi.fn(async (ref: any) => {
          if (hasWritten) throw new Error('Transaction get called after write violation');
          return ref.collectionName === 'clientReceivables' && existingReceivable ? { exists: true, data: () => existingReceivable } : { exists: false, data: () => undefined };
        }),
        set: vi.fn((ref: any, data: any, opts?: any) => { hasWritten = true; txSets.push({ ref, data, opts }); }),
      });
    });
  });

  it('둘 다 없음 → 403·쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'user_staff', userData: { company_code: 'COMP_001', role: 'member', rank: '사원' } });
    mocks.checkWritePermission.mockResolvedValue(false);
    const res = await POST(createReq({ client: 'Acme Corp', amount: 1000000 }));
    expect(res.status).toBe(403);
    expect((await res.json()).error).toContain('canWriteSales 또는 canWriteFinance');
    expect(txCalled).toBe(false);
    expect(txSets).toHaveLength(0);
  });

  it('영업 권한만 + 일반 수금 → 저장', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'user_sales', userData: { company_code: 'COMP_001', role: 'member', rank: '대리' } });
    mocks.checkWritePermission.mockImplementation(async (_uid: string, _cc: string, k: string) => k === 'canWriteSales');
    const res = await POST(createReq({ client: 'Acme Corp', amount: 1000000 }));
    expect(res.status).toBe(200);
    expect(txCalled).toBe(true);
    expect(txSets.length).toBeGreaterThan(0);
  });

  it('영업 권한만 + FX → 403·쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'user_sales', userData: { company_code: 'COMP_001', role: 'member' } });
    mocks.checkWritePermission.mockImplementation(async (_u: string, _c: string, k: string) => k === 'canWriteSales');
    const res = await POST(createReq({
      client: 'Acme Corp', amount: 13500000, currency: 'USD', foreign_amount: 10000, booking_rate: 1300, settlement_rate: 1350,
    }));
    expect(res.status).toBe(403);
    expect(txCalled).toBe(false);
    expect(txSets).toHaveLength(0);
  });

  it('영업 권한만 + receivable_id → 403·쓰기 0', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'user_sales', userData: { company_code: 'COMP_001', role: 'member' } });
    mocks.checkWritePermission.mockImplementation(async (_u: string, _c: string, k: string) => k === 'canWriteSales');
    const res = await POST(createReq({ client: 'Acme Corp', amount: 1000000, receivable_id: 'rec_123' }));
    expect(res.status).toBe(403);
    expect(txCalled).toBe(false);
    expect(txSets).toHaveLength(0);
  });

  it('canWriteFinance 만 있는 사용자 → 허용', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'user_finance', userData: { company_code: 'COMP_001', role: 'member', rank: '대리' } });
    mocks.checkWritePermission.mockImplementation(async (_uid: string, _cc: string, k: string) => k === 'canWriteFinance');
    const res = await POST(createReq({ client: 'Acme Corp', amount: 1000000 }));
    expect(res.status).toBe(200);
    expect(txCalled).toBe(true);
    expect(txSets.length).toBeGreaterThan(0);
  });

  it('금액 -1·"abc" 400 및 쓰기 0회', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'user_trade', userData: { company_code: 'COMP_001', user_name: '무역담당' } });
    for (const badAmount of [-1, 'abc', 0]) {
      const res = await POST(createReq({ client: 'Acme Corp', amount: badAmount }));
      expect(res.status).toBe(400);
      expect((await res.json()).error).toContain('amount');
    }
    expect(txSets).toHaveLength(0);
  });

  it('매출 채권 입금 시 외환차익 발생 (SALES_RECEIVABLE / FX_GAIN): 103/108/907 차대 일치 및 단일 runTransaction 커밋', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'user_trade', userData: { company_code: 'COMP_001', user_name: '무역담당' } });
    const res = await POST(createReq({
      client: 'Acme Corp', amount: 13500000, currency: 'USD', foreign_amount: 10000,
      booking_rate: 1300, settlement_rate: 1350, transaction_type: 'SALES_RECEIVABLE',
    }));
    expect(res.status).toBe(200);
    expect(txCalled).toBe(true);

    const entry = txSets.find((s) => s.ref.collectionName === 'JournalEntries')?.data;
    expect(entry).toMatchObject({ type: 'MANUAL', status: 'DRAFT', source: 'FX_SETTLEMENT', total_amount: 13500000, created_at: 'server-timestamp' });
    expect(entry.lines).toHaveLength(3);
    expect(entry.lines.find((l: any) => l.account_code === '103')).toMatchObject({ debit: 13500000, credit: 0 });
    expect(entry.lines.find((l: any) => l.account_code === '108')).toMatchObject({ debit: 0, credit: 13000000 });
    expect(entry.lines.find((l: any) => l.account_code === '907')).toMatchObject({ account_name: '외환차익', debit: 0, credit: 500000 });
    expect(entry.lines.reduce((acc: number, l: any) => acc + l.debit, 0)).toBe(entry.total_amount);
    expect(entry.lines.reduce((acc: number, l: any) => acc + l.credit, 0)).toBe(entry.total_amount);
  });

  it('매출 채권 입금 시 외환차손 발생 (SALES_RECEIVABLE / FX_LOSS): 103/952/108 차대 일치', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'user_trade', userData: { company_code: 'COMP_001', user_name: '무역담당' } });
    const res = await POST(createReq({
      client: 'Acme Corp', amount: 13000000, currency: 'USD', foreign_amount: 10000,
      booking_rate: 1350, settlement_rate: 1300, transaction_type: 'SALES_RECEIVABLE',
    }));
    expect(res.status).toBe(200);
    const entry = txSets.find((s) => s.ref.collectionName === 'JournalEntries')?.data;
    expect(entry.total_amount).toBe(13500000);
    expect(entry.lines.find((l: any) => l.account_code === '103').debit).toBe(13000000);
    expect(entry.lines.find((l: any) => l.account_code === '952')).toMatchObject({ account_name: '외환차손', debit: 500000 });
    expect(entry.lines.find((l: any) => l.account_code === '108').credit).toBe(13500000);
    expect(entry.lines.reduce((acc: number, l: any) => acc + l.debit, 0)).toBe(entry.total_amount);
    expect(entry.lines.reduce((acc: number, l: any) => acc + l.credit, 0)).toBe(entry.total_amount);
  });

  it('매입 채무 결제 시 외환차손 발생 (PURCHASE_PAYABLE / FX_LOSS): 251/952/103 차대 일치', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'user_trade', userData: { company_code: 'COMP_001', user_name: '무역담당' } });
    const res = await POST(createReq({
      client: 'Global Supplier', amount: 13500000, currency: 'USD', foreign_amount: 10000,
      booking_rate: 1300, settlement_rate: 1350, transaction_type: 'PURCHASE_PAYABLE',
    }));
    expect(res.status).toBe(200);
    const entry = txSets.find((s) => s.ref.collectionName === 'JournalEntries')?.data;
    expect(entry.total_amount).toBe(13500000);
    expect(entry.lines.find((l: any) => l.account_code === '251').debit).toBe(13000000);
    expect(entry.lines.find((l: any) => l.account_code === '952').debit).toBe(500000);
    expect(entry.lines.find((l: any) => l.account_code === '103').credit).toBe(13500000);
    expect(entry.lines.reduce((acc: number, l: any) => acc + l.debit, 0)).toBe(entry.total_amount);
    expect(entry.lines.reduce((acc: number, l: any) => acc + l.credit, 0)).toBe(entry.total_amount);
  });

  it('환율 변동 없음 (EVEN): 차익/차손 줄 없이 2줄 전표 발행', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'user_trade', userData: { company_code: 'COMP_001', user_name: '무역담당' } });
    const res = await POST(createReq({
      client: 'Acme Corp', amount: 13000000, currency: 'USD', foreign_amount: 10000,
      booking_rate: 1300, settlement_rate: 1300, transaction_type: 'SALES_RECEIVABLE',
    }));
    expect(res.status).toBe(200);
    const entry = txSets.find((s) => s.ref.collectionName === 'JournalEntries')?.data;
    expect(entry.lines).toHaveLength(2);
    expect(entry.lines.find((l: any) => l.account_code === '103').debit).toBe(13000000);
    expect(entry.lines.find((l: any) => l.account_code === '108').credit).toBe(13000000);
  });

  it('정상 → 세 쓰기 (수금 기록 + 외환 전표 + clientReceivables 갱신)', async () => {
    mocks.verifyUser.mockResolvedValue({ uid: 'user_trade', userData: { company_code: 'COMP_001', user_name: '무역담당' } });
    existingReceivable = { totalCollected: 5000000, totalSales: 20000000, status: 'PARTIAL' };
    const res = await POST(createReq({
      client: 'Acme Corp', amount: 13500000, currency: 'USD', foreign_amount: 10000,
      booking_rate: 1300, settlement_rate: 1350, receivable_id: 'rec_doc_001',
    }));
    expect(res.status).toBe(200);
    expect(txCalled).toBe(true);
    expect(txSets).toHaveLength(3);

    const coll = txSets.find((s) => s.ref.collectionName === 'Collections')?.data;
    const jnl = txSets.find((s) => s.ref.collectionName === 'JournalEntries')?.data;
    const rec = txSets.find((s) => s.ref.collectionName === 'clientReceivables')?.data;
    expect(coll).toMatchObject({ created_at: 'server-timestamp', amount: 13500000 });
    expect(jnl).toMatchObject({ created_at: 'server-timestamp' });
    expect(rec).toMatchObject({ totalCollected: 18500000, last_collected_at: 'server-timestamp' });
  });
});
