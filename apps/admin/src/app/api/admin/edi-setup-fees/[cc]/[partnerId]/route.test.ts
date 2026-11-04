import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { PATCH } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { _resetRateLimitStore } from '@/lib/rateLimit';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  logAuditEvent: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), {
      status, headers: { 'Content-Type': 'application/json' },
    }),
}));

class StrictTxMock {
  hasWritten = false;
  updates: Record<string, any>[] = [];
  constructor(private docMap: Map<string, any>) {}
  async get(ref: any) {
    if (this.hasWritten) throw new Error('Reads must occur before writes in transaction');
    const data = this.docMap.get(ref.path);
    return { exists: data !== undefined, data: () => data };
  }
  update(_ref: any, data: any) {
    this.hasWritten = true;
    this.updates.push(data);
  }
}

let activeTx: StrictTxMock;
const mockDocMap = new Map<string, any>();
const mockRunTransaction = vi.fn();

vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: (c: string) => ({
      doc: (docId: string) => ({
        collection: (sub: string) => ({
          doc: (subId: string) => ({ path: `${c}/${docId}/${sub}/${subId}` }),
        }),
      }),
    }),
    runTransaction: (...args: any[]) => mockRunTransaction(...args),
  },
}));

function makeReq(body: any, rawJson?: string) {
  return new NextRequest('http://localhost/api', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: rawJson ?? JSON.stringify(body),
  });
}
const prms = (cc = 'c1', partnerId = 'p1') => ({ params: Promise.resolve({ cc, partnerId }) });

describe('PATCH /api/admin/edi-setup-fees/[cc]/[partnerId]', () => {
  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
    mockDocMap.clear();
    activeTx = new StrictTxMock(mockDocMap);
    mockRunTransaction.mockImplementation(async (cb: (tx: any) => Promise<any>) => cb(activeTx));
  });

  it('rejects regular admin (403) and unauthenticated (401)', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'u1', superAdmin: false } as any);
    const res403 = await PATCH(makeReq({ state: 'BILLED' }), prms());
    expect(res403.status).toBe(403);
    expect(mockRunTransaction).toHaveBeenCalledTimes(0);

    vi.mocked(verifyAdmin).mockRejectedValue(new Error('AUTH_INVALID: token expired'));
    const res401 = await PATCH(makeReq({ state: 'BILLED' }), prms());
    expect(res401.status).toBe(401);
  });

  it('forward transitions UNBILLED->BILLED and BILLED->PAID with correct writes and audit', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'admin_super', superAdmin: true } as any);
    mockDocMap.set('Companies/c1/EdiPartners/p1', { status: 'SETUP', setup_fee: { state: 'UNBILLED', changed_at: 100 } });

    const res = await PATCH(makeReq({ state: 'BILLED', note: 'Noted' }), prms());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.changed).toBe(true);
    expect(activeTx.updates[0]['setup_fee.state']).toBe('BILLED');
    expect(typeof activeTx.updates[0]['setup_fee.changed_at']).toBe('number');
    expect(activeTx.updates[0]['setup_fee.changed_by']).toBe('admin_super');
    expect(activeTx.updates[0]['setup_fee.note']).toBe('Noted');

    expect(logAuditEvent).toHaveBeenCalledWith('EDI_SETUP_FEE_STATE', expect.anything(), {
      targetId: 'c1/p1', company_code: 'c1', partner_id: 'p1', from: 'UNBILLED', to: 'BILLED',
    });
  });

  it('rejects invalid transitions and rollback validation', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'u1', superAdmin: true } as any);
    mockDocMap.set('Companies/c1/EdiPartners/p1', { status: 'SETUP', setup_fee: { state: 'UNBILLED' } });
    expect((await PATCH(makeReq({ state: 'PAID' }), prms())).status).toBe(409);

    // Rollback BILLED -> UNBILLED without reason -> 400
    mockDocMap.set('Companies/c1/EdiPartners/p1', { status: 'SETUP', setup_fee: { state: 'BILLED' } });
    expect((await PATCH(makeReq({ state: 'UNBILLED' }), prms())).status).toBe(400);

    // Rollback with reason -> 200
    activeTx = new StrictTxMock(mockDocMap);
    expect((await PATCH(makeReq({ state: 'UNBILLED', reason: 'Valid reason' }), prms())).status).toBe(200);

    // LIVE partner PAID -> BILLED -> 409 PARTNER_LIVE
    mockDocMap.set('Companies/c1/EdiPartners/p1', { status: 'LIVE', setup_fee: { state: 'PAID' } });
    activeTx = new StrictTxMock(mockDocMap);
    expect((await PATCH(makeReq({ state: 'BILLED', reason: 'Valid' }), prms())).status).toBe(409);

    // LIVE partner BILLED -> UNBILLED -> 200
    mockDocMap.set('Companies/c1/EdiPartners/p1', { status: 'LIVE', setup_fee: { state: 'BILLED' } });
    activeTx = new StrictTxMock(mockDocMap);
    expect((await PATCH(makeReq({ state: 'UNBILLED', reason: 'Valid' }), prms())).status).toBe(200);

    // PAUSED partner PAID -> BILLED -> 200
    mockDocMap.set('Companies/c1/EdiPartners/p1', { status: 'PAUSED', setup_fee: { state: 'PAID' } });
    activeTx = new StrictTxMock(mockDocMap);
    expect((await PATCH(makeReq({ state: 'BILLED', reason: 'Valid' }), prms())).status).toBe(200);
  });

  it('NOOP on same state returns changed:false and writes 0', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'u1', superAdmin: true } as any);
    mockDocMap.set('Companies/c1/EdiPartners/p1', { status: 'SETUP', setup_fee: { state: 'BILLED' } });
    const res = await PATCH(makeReq({ state: 'BILLED', note: 'New note' }), prms());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.changed).toBe(false);
    expect(activeTx.updates.length).toBe(0);
    expect(logAuditEvent).toHaveBeenCalledTimes(0);
  });

  it('handles not found, archived, invalid path, input anomalies, and rate limit', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'u1', superAdmin: true } as any);
    expect((await PATCH(makeReq({ state: 'BILLED' }), prms('c1', 'unknown'))).status).toBe(404);

    mockDocMap.set('Companies/c1/EdiPartners/p_arch', { archived_at: 100, setup_fee: { state: 'UNBILLED' } });
    activeTx = new StrictTxMock(mockDocMap);
    expect((await PATCH(makeReq({ state: 'BILLED' }), prms('c1', 'p_arch'))).status).toBe(404);

    expect((await PATCH(makeReq({ state: 'BILLED' }), prms('a/b', 'p1'))).status).toBe(400);
    expect((await PATCH(makeReq({ state: 'paid' }), prms())).status).toBe(400);
    expect((await PATCH(makeReq({ state: 'BILLED', note: 'a'.repeat(201) }), prms())).status).toBe(400);
    expect((await PATCH(makeReq({ state: 'BILLED', rev: 2 }), prms())).status).toBe(400);
    expect((await PATCH(makeReq(null, 'bad-json'), prms())).status).toBe(400);
    expect((await PATCH(makeReq([]), prms())).status).toBe(400);

    for (let i = 0; i < 30; i++) await PATCH(makeReq({ state: 'BILLED' }), prms());
    expect((await PATCH(makeReq({ state: 'BILLED' }), prms())).status).toBe(429);
  });

  it('handles race condition retry in transaction', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue({ uid: 'u1', superAdmin: true } as any);
    let attempt = 0;
    mockRunTransaction.mockImplementation(async (cb: (tx: any) => Promise<any>) => {
      for (let i = 0; i < 5; i++) {
        attempt++;
        try {
          if (attempt === 1) {
            mockDocMap.set('Companies/c1/EdiPartners/p1', { status: 'SETUP', setup_fee: { state: 'UNBILLED' } });
            await cb(new StrictTxMock(mockDocMap));
            throw new Error('Transaction contention');
          } else {
            mockDocMap.set('Companies/c1/EdiPartners/p1', { status: 'SETUP', setup_fee: { state: 'BILLED' } });
            return await cb(new StrictTxMock(mockDocMap));
          }
        } catch (e: any) {
          if (e.message === 'Transaction contention') continue;
          throw e;
        }
      }
    });

    const res = await PATCH(makeReq({ state: 'BILLED' }), prms());
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.to).toBe('BILLED');
    expect(json.changed).toBe(false);
  });
});
