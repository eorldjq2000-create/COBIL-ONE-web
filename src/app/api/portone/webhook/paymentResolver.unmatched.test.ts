import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import crypto from 'crypto';
import { createFakeDb } from '@/lib/billing/testing/fakeDb';

const mocks = vi.hoisted(() => ({
  getAdminDb: vi.fn(),
  fetchWithTimeout: vi.fn(),
}));

vi.mock('@/lib/firebase-admin', () => ({ getAdminDb: mocks.getAdminDb }));
vi.mock('@/lib/fetchWithTimeout', () => ({ fetchWithTimeout: mocks.fetchWithTimeout }));
vi.mock('firebase-admin/firestore', () => ({ FieldValue: { serverTimestamp: () => 'SERVER_TIMESTAMP' } }));

import { POST } from './route';

describe('paymentResolver unmatched tests', () => {
  const base64Secret = Buffer.from('mfkq9r8gabcdefghijklmnopqrstuvwxyz0123456789+/=').toString('base64');
  const secretKey = Buffer.from(base64Secret, 'base64');

  const makeReq = (paymentId: string) => {
    const payload = JSON.stringify({ type: 'Transaction.Paid', data: { paymentId } });
    const ts = Math.floor(Date.now() / 1000);
    const sig = crypto.createHmac('sha256', secretKey).update(`msg_t.${ts}.${payload}`).digest('base64');
    return new NextRequest('http://localhost:3000/api/portone/webhook', {
      method: 'POST',
      body: payload,
      headers: { 'webhook-id': 'msg_t', 'webhook-timestamp': String(ts), 'webhook-signature': `v1,${sig}` },
    });
  };

  const mockPortOnePaid = (paymentId: string, uid = 'user-1', total = 50000) => {
    mocks.fetchWithTimeout.mockResolvedValue({
      ok: true,
      json: async () => ({
        id: paymentId,
        status: 'PAID',
        currency: 'KRW',
        amount: { total },
        customer: { id: uid },
      }),
    });
  };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.PORTONE_WEBHOOK_SECRET = `whsec_${base64Secret}`;
    process.env.PORTONE_API_SECRET = 'test_api_secret';
  });

  it('pending 없음 -> create 1회(status UNMATCHED_PAID_REVIEW_REQUIRED, company_code, uid, amount), Companies 쓰기 0, 200', async () => {
    const db = createFakeDb({
      'Users/user-1': { company_code: 'COMP_A', role: 'master' },
      'Companies/COMP_A': { name: 'Company A' },
    });
    mocks.getAdminDb.mockReturnValue(db);
    mockPortOnePaid('pay-unmatched-1', 'user-1', 45000);

    const res = await POST(makeReq('pay-unmatched-1'));
    expect(res.status).toBe(200);

    const createWrites = db.writes.filter((w) => w.type === 'create' && w.path === 'PendingPayments/pay-unmatched-1');
    expect(createWrites).toHaveLength(1);
    expect(createWrites[0].data).toEqual(expect.objectContaining({
      status: 'UNMATCHED_PAID_REVIEW_REQUIRED',
      company_code: 'COMP_A',
      uid: 'user-1',
      amount: 45000,
    }));

    const companyWrites = db.writes.filter((w) => w.path.startsWith('Companies'));
    expect(companyWrites).toHaveLength(0);
  });

  it('이미 기록 있음(create throw) -> 200, Companies 쓰기 0', async () => {
    const db = createFakeDb({
      'Users/user-1': { company_code: 'COMP_A', role: 'master' },
      'Companies/COMP_A': { name: 'Company A' },
    });
    const originalCol = db.collection.bind(db);
    db.collection = (colName: string) => {
      const col = originalCol(colName);
      if (colName === 'PendingPayments') {
        const origDoc = col.doc.bind(col);
        col.doc = (id: string) => {
          const doc = origDoc(id);
          if (id === 'pay-race') {
            doc.create = vi.fn().mockRejectedValue(new Error('ALREADY_EXISTS'));
          }
          return doc;
        };
      }
      return col;
    };
    mocks.getAdminDb.mockReturnValue(db);
    mockPortOnePaid('pay-race', 'user-1', 45000);

    const res = await POST(makeReq('pay-race'));
    expect(res.status).toBe(200);

    const companyWrites = db.writes.filter((w) => w.path.startsWith('Companies'));
    expect(companyWrites).toHaveLength(0);
  });

  it("paymentId 'pay-renew' 도 똑같이 UNMATCHED", async () => {
    const db = createFakeDb({
      'Users/user-1': { company_code: 'COMP_A', role: 'master' },
      'Companies/COMP_A': { name: 'Company A', auto_renew: true, billingKey: 'bkey_123' },
    });
    mocks.getAdminDb.mockReturnValue(db);
    mockPortOnePaid('pay-renew', 'user-1', 30000);

    const res = await POST(makeReq('pay-renew'));
    expect(res.status).toBe(200);

    const createWrites = db.writes.filter((w) => w.type === 'create' && w.path === 'PendingPayments/pay-renew');
    expect(createWrites).toHaveLength(1);
    expect(createWrites[0].data).toEqual(expect.objectContaining({
      status: 'UNMATCHED_PAID_REVIEW_REQUIRED',
      company_code: 'COMP_A',
      uid: 'user-1',
      amount: 30000,
    }));

    const companyWrites = db.writes.filter((w) => w.path.startsWith('Companies'));
    expect(companyWrites).toHaveLength(0);
  });
});
