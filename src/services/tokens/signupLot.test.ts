import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { createMockFirestore, MockFieldValue } from './tokenTestFirestore';
import { readTokenState } from './tokenLedger';

const mocks = vi.hoisted(() => ({
  verifyFirebaseIdToken: vi.fn(),
  verifyTokenWithMfa: vi.fn(),
  mockDb: null as any,
}));

vi.mock('@/lib/verify-firebase-token', () => ({
  verifyFirebaseIdToken: (...args: any[]) => mocks.verifyFirebaseIdToken(...args),
}));

vi.mock('@/lib/api-auth', () => ({
  verifyTokenWithMfa: (...args: any[]) => mocks.verifyTokenWithMfa(...args),
}));

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: () => mocks.mockDb,
}));

vi.mock('firebase-admin/firestore', () => ({
  FieldValue: {
    serverTimestamp: () => MockFieldValue.serverTimestamp(),
    increment: (n: number) => MockFieldValue.increment(n),
    delete: () => MockFieldValue.delete(),
  },
}));

import { POST as registerMasterPost } from '@/app/api/auth/register-master/route';
import { POST as createPersonalPost } from '@/app/api/companies/create-personal/route';

describe('Token Lots Signup (SPEC §3-2 G4 & §4)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.mockDb = createMockFirestore();
  });

  it('register-master creates 10000 bonus lot, ledger, and migrated flag in transaction', async () => {
    const uid = 'master_user_1';
    mocks.verifyFirebaseIdToken.mockResolvedValue({ uid, email: 'master@cobil.kr' });

    const req = new NextRequest('http://localhost:3000/api/auth/register-master', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token' },
      body: JSON.stringify({ companyName: '신규 주식회사', userName: '홍길동', agreeTerms: true, agreePrivacy: true, agreeDpa: true }),
    });

    const res = await registerMasterPost(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    const target_cc = body.company_code;
    expect(target_cc).toBeTruthy();

    const companySnap = await mocks.mockDb.doc(`Companies/${target_cc}`).get();
    expect(companySnap.exists).toBe(true);
    const cData = companySnap.data();
    expect(cData.ai_token_balance).toBe(10000);
    expect(cData.token_lots_migrated_at).toBeTruthy();

    const lotSnap = await mocks.mockDb.doc(`Companies/${target_cc}/TokenLots/SIGNUP`).get();
    expect(lotSnap.exists).toBe(true);
    const lotData = lotSnap.data();
    expect(lotData.kind).toBe('BONUS');
    expect(lotData.source).toBe('SIGNUP');
    expect(lotData.granted).toBe(10000);
    expect(lotData.remaining).toBe(10000);
    expect(lotData.status).toBe('ACTIVE');
    expect(lotData.paid_won).toBeNull();
    expect(lotData.expires_at).toBeTruthy();

    const txDocs = mocks.mockDb._queryDocs(`Companies/${target_cc}/CoinTransactions`, []);
    expect(txDocs).toHaveLength(1);
    const txData = txDocs[0].data();
    expect(txData.type).toBe('SIGNUP');
    expect(txData.amount).toBe(10000);
    expect(txData.status).toBe('COMPLETED');
    expect(txData.balance_after).toBe(10000);
    expect(txData.allocations).toEqual([{ lot_id: 'SIGNUP', kind: 'BONUS', amount: 10000 }]);

    await mocks.mockDb.runTransaction(async (t: any) => {
      const state = await readTokenState(t, mocks.mockDb, target_cc);
      expect(state.migrated).toBe(true);
      expect(state.balance).toBe(10000);
      expect(state.activeLots).toHaveLength(1);
      expect(state.activeLots[0].id).toBe('SIGNUP');
    });
  });

  it('create-personal creates 10000 bonus lot, ledger, and migrated flag', async () => {
    const uid = 'personal_user_1';
    mocks.verifyTokenWithMfa.mockResolvedValue({
      status: 200,
      uid,
      decoded: { auth_time: 1000, mfa_auth_time: 1000, email: 'personal@cobil.kr' },
    });

    const req = new NextRequest('http://localhost:3000/api/companies/create-personal', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token' },
      body: JSON.stringify({ agreeTerms: true, agreePrivacy: true }),
    });

    const res = await createPersonalPost(req);
    expect(res.status).toBe(200);

    const companySnap = await mocks.mockDb.doc(`Companies/${uid}`).get();
    expect(companySnap.exists).toBe(true);
    const cData = companySnap.data();
    expect(cData.ai_token_balance).toBe(10000);
    expect(cData.token_lots_migrated_at).toBeTruthy();

    const lotSnap = await mocks.mockDb.doc(`Companies/${uid}/TokenLots/SIGNUP`).get();
    expect(lotSnap.exists).toBe(true);
    const lotData = lotSnap.data();
    expect(lotData.kind).toBe('BONUS');
    expect(lotData.source).toBe('SIGNUP');
    expect(lotData.granted).toBe(10000);
    expect(lotData.remaining).toBe(10000);
    expect(lotData.status).toBe('ACTIVE');

    const txDocs = mocks.mockDb._queryDocs(`Companies/${uid}/CoinTransactions`, []);
    expect(txDocs).toHaveLength(1);
    expect(txDocs[0].data().type).toBe('SIGNUP');
    expect(txDocs[0].data().amount).toBe(10000);
    expect(txDocs[0].data().balance_after).toBe(10000);
  });

  it('create-personal is idempotent and preserves existing company lots', async () => {
    const uid = 'existing_personal_user';
    mocks.verifyTokenWithMfa.mockResolvedValue({
      status: 200,
      uid,
      decoded: { auth_time: 1000, mfa_auth_time: 1000, email: 'existing@cobil.kr' },
    });

    await mocks.mockDb.doc(`Companies/${uid}`).set({
      company_name: '기존 개인 창고',
      ai_token_balance: 5000,
      token_lots_migrated_at: new Date('2026-01-01'),
    });
    await mocks.mockDb.doc(`Companies/${uid}/TokenLots/SIGNUP`).set({
      kind: 'BONUS',
      granted: 10000,
      remaining: 5000,
      status: 'ACTIVE',
    });

    const req = new NextRequest('http://localhost:3000/api/companies/create-personal', {
      method: 'POST',
      headers: { Authorization: 'Bearer test-token' },
      body: JSON.stringify({ agreeTerms: true, agreePrivacy: true }),
    });

    const res = await createPersonalPost(req);
    expect(res.status).toBe(200);

    const companySnap = await mocks.mockDb.doc(`Companies/${uid}`).get();
    expect(companySnap.data().ai_token_balance).toBe(5000);

    const lotSnap = await mocks.mockDb.doc(`Companies/${uid}/TokenLots/SIGNUP`).get();
    expect(lotSnap.data().remaining).toBe(5000);

    const txDocs = mocks.mockDb._queryDocs(`Companies/${uid}/CoinTransactions`, []);
    expect(txDocs).toHaveLength(0);
  });
});
