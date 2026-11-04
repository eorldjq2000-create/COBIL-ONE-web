import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { POST } from './route';
import { verifyAdmin, logAuditEvent } from '@/lib/auth/verifyAdmin';
import { _resetRateLimitStore } from '@/lib/rateLimit';

vi.mock('@/lib/auth/verifyAdmin', () => ({
  verifyAdmin: vi.fn(),
  logAuditEvent: vi.fn(),
  createErrorResponse: (msg: string, status: number) =>
    new Response(JSON.stringify({ error: msg }), { status, headers: { 'Content-Type': 'application/json' } }),
}));

const mockTx = { get: vi.fn(), set: vi.fn() };
vi.mock('@/lib/firebase-admin', () => ({
  adminDb: {
    collection: vi.fn(() => ({ doc: vi.fn(() => ({})) })),
    runTransaction: vi.fn(async (cb) => cb(mockTx)),
  },
}));

function makeSession(overrides?: Record<string, unknown>) {
  return {
    uid: 'super_123',
    email: 'super@cobil.kr',
    role: 'admin',
    superAdmin: true,
    sessionToken: 'token123',
    authTime: Math.floor(Date.now() / 1000) - 10,
    mfa: { outcome: 'ok' as const },
    ...overrides,
  };
}

function postCreds(body: unknown) {
  return POST(new NextRequest('http://localhost:3000/api/admin/popbill/credentials', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  }));
}

describe('POST /api/admin/popbill/credentials', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    _resetRateLimitStore();
    vi.clearAllMocks();
    process.env = { ...originalEnv, POPBILL_KEY_ENCRYPTION_VERSION: '1', POPBILL_KEY_ENCRYPTION_SECRET: 'a'.repeat(32) };
    mockTx.get.mockResolvedValue({
      exists: true,
      data: () => ({ popbill_id: 'existing_link', popbill_auth_key_enc: 'v1.fake', popbill_mode: 'test' }),
    });
  });

  it('updates link_id and secret_key successfully for fresh superAdmin without leaking secrets', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(makeSession());
    const secretKeyPlain = 'my-secret-key-123456';
    const consoleSpy = vi.spyOn(console, 'log').mockImplementation(() => {});

    const res = await postCreds({ link_id: 'new_link_id', secret_key: secretKeyPlain });
    expect(res.status).toBe(200);
    const bodyText = await res.text();
    expect(bodyText).not.toContain(secretKeyPlain);

    const data = JSON.parse(bodyText);
    expect(data.success).toBe(true);
    expect(data.key_version).toBe(1);

    expect(mockTx.set).toHaveBeenCalledTimes(1);
    const setArg = mockTx.set.mock.calls[0][1];
    expect(setArg.popbill_id).toBe('new_link_id');
    expect(setArg.popbill_auth_key_enc.startsWith('v1.')).toBe(true);
    expect(setArg.popbill_key_version).toBe(1);
    expect(setArg.popbill_auth_key).toEqual(FieldValue.delete());
    expect(JSON.stringify(setArg)).not.toContain(secretKeyPlain);

    expect(logAuditEvent).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(vi.mocked(logAuditEvent).mock.calls[0][2])).not.toContain(secretKeyPlain);
    expect(consoleSpy).not.toHaveBeenCalledWith(expect.stringContaining(secretKeyPlain));
    consoleSpy.mockRestore();
  });

  it('transitions to live when confirm_live is true and keys exist in document', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(makeSession());
    const res = await postCreds({ mode: 'live', confirm_live: true });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.mode_before).toBe('test');
    expect(data.mode_after).toBe('live');
    expect(data.key_version).toBeNull();
  });

  const rejectionCases = [
    { name: 'normal admin', session: makeSession({ superAdmin: false }), body: { link_id: 'l' }, status: 403 },
    { name: 'unauthenticated', err: 'AUTH_MISSING: Token required', body: { link_id: 'l' }, status: 401 },
    { name: 'live without confirm', session: makeSession(), body: { mode: 'live' }, status: 400, errCode: 'LIVE_CONFIRM_REQUIRED' },
    { name: 'live without secret', session: makeSession(), body: { mode: 'live', confirm_live: true }, status: 400, doc: { popbill_id: 'l' }, errCode: 'LIVE_REQUIRES_KEYS' },
    { name: 'unknown keys', session: makeSession(), body: { link_id: 'l', extra: 1 }, status: 400 },
    { name: 'empty body', session: makeSession(), body: {}, status: 400 },
    { name: 'bad json', session: makeSession(), raw: 'bad_json', status: 400 },
    { name: 'encryption env missing', session: makeSession(), body: { secret_key: 'key-1234567890123456' }, status: 503, dropEnv: true },
  ];

  it.each(rejectionCases)('rejects $name with status $status and 0 writes', async (tc) => {
    if (tc.dropEnv) delete process.env.POPBILL_KEY_ENCRYPTION_SECRET;
    if (tc.doc) mockTx.get.mockResolvedValue({ exists: true, data: () => tc.doc });
    if (tc.err) vi.mocked(verifyAdmin).mockRejectedValue(new Error(tc.err));
    else vi.mocked(verifyAdmin).mockResolvedValue(tc.session);

    const res = await postCreds(tc.raw ?? tc.body);
    expect(res.status).toBe(tc.status);
    if (tc.errCode) expect((await res.json()).error).toBe(tc.errCode);
    expect(mockTx.set).toHaveBeenCalledTimes(0);
  });

  const stepUpFields = [
    { label: 'secret_key', payload: { secret_key: 'my-new-secret-123' } },
    { label: 'link_id', payload: { link_id: 'new_link' } },
    { label: 'mode test', payload: { mode: 'test' } },
    { label: 'mode live', payload: { mode: 'live', confirm_live: true } },
  ];
  const staleMfa = [
    { name: '301s ago', session: makeSession({ authTime: Math.floor(Date.now() / 1000) - 301 }) },
    { name: 'challenge', session: makeSession({ mfa: { outcome: 'challenge' } }) },
    { name: 'grace', session: makeSession({ mfa: { outcome: 'grace' } }) },
    { name: 'enroll', session: makeSession({ mfa: { outcome: 'enroll' } }) },
    { name: 'not_configured', session: makeSession({ mfa: { outcome: 'not_configured' } }) },
  ];

  it.each(stepUpFields.flatMap((f) => staleMfa.map((s) => ({ ...f, ...s }))))(
    'rejects step-up for $label when $name with 403 STEP_UP_REQUIRED',
    async ({ payload, session }) => {
      vi.mocked(verifyAdmin).mockResolvedValue(session);
      const res = await postCreds(payload);
      expect(res.status).toBe(403);
      expect((await res.json()).error).toContain('STEP_UP_REQUIRED');
      expect(mockTx.set).toHaveBeenCalledTimes(0);
    }
  );

  it.each(stepUpFields)('accepts step-up for $label when 299s ago and outcome ok', async ({ payload }) => {
    vi.mocked(verifyAdmin).mockResolvedValue(
      makeSession({ authTime: Math.floor(Date.now() / 1000) - 299, mfa: { outcome: 'ok' } })
    );
    const res = await postCreds(payload);
    expect(res.status).toBe(200);
    expect(mockTx.set).toHaveBeenCalledTimes(1);
  });

  it('handles race condition / retry where keys vanish on second read', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(makeSession());
    let getCall = 0;
    mockTx.get.mockImplementation(async () => {
      getCall++;
      return { exists: true, data: () => (getCall === 1 ? { popbill_id: 'link', popbill_auth_key_enc: 'enc' } : {}) };
    });

    const { adminDb } = await import('@/lib/firebase-admin');
    vi.mocked(adminDb.runTransaction).mockImplementationOnce(async (cb: any) => {
      try { await cb(mockTx); } finally { mockTx.set.mockClear(); }
      return await cb(mockTx);
    });

    const res = await postCreds({ mode: 'live', confirm_live: true });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('LIVE_REQUIRES_KEYS');
    expect(mockTx.set).toHaveBeenCalledTimes(0);
  });

  it('accurately reports mode_before and mode_after on live -> test downgrade', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(makeSession());
    mockTx.get.mockResolvedValue({ exists: true, data: () => ({ popbill_mode: 'live' }) });

    const res = await postCreds({ mode: 'test' });
    expect(res.status).toBe(200);
    const data = await res.json();
    expect(data.mode_before).toBe('live');
    expect(data.mode_after).toBe('test');
  });

  it('enforces rate limit on 21st call', async () => {
    vi.mocked(verifyAdmin).mockResolvedValue(makeSession());
    for (let i = 0; i < 20; i++) {
      expect((await postCreds({ link_id: 'link_' + i })).status).toBe(200);
    }
    const res21 = await postCreds({ link_id: 'link_21' });
    expect(res21.status).toBe(429);
    expect((await res21.json()).error).toContain('RATE_LIMIT_EXCEEDED');
  });
});
