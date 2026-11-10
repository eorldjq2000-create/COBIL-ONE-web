import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { authenticateOperator, ACCESS_COOKIE } from './operatorAuth';
import { verifyAccessToken } from '../../../../src/server/auth/verifyAccessToken';
import { getAdminPool } from '../../../../src/server/db/adminPool';
import { resolveIdentity } from '../../../../src/server/auth/resolveIdentity';

vi.mock('../../../../src/server/db/adminPool', () => ({
  getAdminPool: vi.fn(),
}));

vi.mock('../../../../src/server/auth/resolveIdentity', () => ({
  resolveIdentity: vi.fn(),
}));

vi.mock('../../../../src/server/auth/verifyAccessToken', () => ({
  verifyAccessToken: vi.fn(),
}));

describe('operatorAuth: same-origin protection on cookie authentication', () => {
  const originalEnv = { ...process.env };
  const validUid = '33333333-3333-3333-3333-333333333333';
  const validOperatorId = '11111111-1111-1111-1111-111111111111';
  const sessionId = '22222222-2222-4222-8222-222222222222';
  const mockToken = 'header.payload.signature';
  let mockClient: any;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SUPABASE_JWT_ISSUER = 'https://supabase.local/auth/v1';
    process.env.AUTH_PUBLIC_KEY_PEM = '-----BEGIN PUBLIC KEY-----\nMOCK\n-----END PUBLIC KEY-----';

    mockClient = {
      query: vi.fn().mockResolvedValue({ rows: [{ verified_at: 1700000050 }] }),
      release: vi.fn(),
    };
    vi.mocked(getAdminPool).mockReturnValue({
      connect: vi.fn().mockResolvedValue(mockClient),
    } as any);

    vi.mocked(verifyAccessToken).mockResolvedValue({
      id: validUid,
      payload: { aal: 'aal2', session_id: sessionId, amr: [{ method: 'totp', timestamp: 1700000000 }] },
    } as any);

    vi.mocked(resolveIdentity).mockResolvedValue({
      operator: { id: validOperatorId, status: 'ACTIVE' },
    } as any);
  });

  afterEach(() => {
    process.env = { ...originalEnv };
  });

  it('rejects cross-origin POST with cookie auth (403 AUTH_FORBIDDEN) with zero side effects', async () => {
    const req = new Request('https://admin.cobil.kr/api/admin/action', {
      method: 'POST',
      headers: {
        cookie: `${ACCESS_COOKIE}=${mockToken}`,
        origin: 'https://evil-attacker.com',
      },
    });

    await expect(authenticateOperator(req)).rejects.toMatchObject({
      status: 403,
      code: 'AUTH_FORBIDDEN',
    });

    // 부수효과 0: 토큰 검증, DB 연결 및 신원 조회가 일체 발생하지 않아야 함
    expect(verifyAccessToken).not.toHaveBeenCalled();
    expect(getAdminPool).not.toHaveBeenCalled();
    expect(resolveIdentity).not.toHaveBeenCalled();
  });

  it('rejects sec-fetch-site cross-site POST with cookie auth with zero side effects', async () => {
    const req = new Request('https://admin.cobil.kr/api/admin/action', {
      method: 'POST',
      headers: {
        cookie: `${ACCESS_COOKIE}=${mockToken}`,
        origin: 'https://admin.cobil.kr',
        'sec-fetch-site': 'cross-site',
      },
    });

    await expect(authenticateOperator(req)).rejects.toMatchObject({
      status: 403,
      code: 'AUTH_FORBIDDEN',
    });

    expect(verifyAccessToken).not.toHaveBeenCalled();
    expect(getAdminPool).not.toHaveBeenCalled();
  });

  it('allows same-origin POST with cookie auth', async () => {
    const req = new Request('https://admin.cobil.kr/api/admin/action', {
      method: 'POST',
      headers: {
        cookie: `${ACCESS_COOKIE}=${mockToken}`,
        origin: 'https://admin.cobil.kr',
      },
    });

    const session = await authenticateOperator(req);
    expect(session.uid).toBe(validUid);
    expect(session.operatorId).toBe(validOperatorId);
    expect(verifyAccessToken).toHaveBeenCalledWith(mockToken);
  });

  it('allows cross-origin POST when using Bearer auth (Bearer is unaffected)', async () => {
    const req = new Request('https://admin.cobil.kr/api/admin/action', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${mockToken}`,
        origin: 'https://external-client.com',
      },
    });

    const session = await authenticateOperator(req);
    expect(session.uid).toBe(validUid);
    expect(session.operatorId).toBe(validOperatorId);
    expect(verifyAccessToken).toHaveBeenCalledWith(mockToken);
  });

  it('allows cookie auth for GET and HEAD requests without same-origin requirement', async () => {
    for (const method of ['GET', 'HEAD']) {
      const req = new Request('https://admin.cobil.kr/api/admin/action', {
        method,
        headers: {
          cookie: `${ACCESS_COOKIE}=${mockToken}`,
          origin: 'https://external-client.com',
        },
      });

      const session = await authenticateOperator(req);
      expect(session.uid).toBe(validUid);
    }
  });
  it.each([undefined, null, '', 'not-a-uuid', sessionId])('rejects unapproved AAL2 session %j without writes', async (session_id) => {
    vi.mocked(verifyAccessToken).mockResolvedValue({ id: validUid, payload: { aal: 'aal2', session_id } } as any);
    mockClient.query.mockResolvedValue({ rows: [{ verified_at: null }] });
    const req = new Request('https://admin.cobil.kr/api/admin/action', { headers: { authorization: `Bearer ${mockToken}` } });
    await expect(authenticateOperator(req)).rejects.toMatchObject({ status: 403, code: 'MFA_REQUIRED' });
    expect(mockClient.query.mock.calls.every(([sql]: [string]) => sql.startsWith('SELECT '))).toBe(true);
    expect(mockClient.release).toHaveBeenCalledTimes(1);
  });
  it('allows an unapproved AAL2 session only as pending MFA on the exact route', async () => {
    mockClient.query.mockResolvedValue({ rows: [{ verified_at: null }] });
    const req = new Request('https://admin.cobil.kr/api/v2/operator/me', { headers: { authorization: `Bearer ${mockToken}` } });
    const session = await authenticateOperator(req, { mfaPending: true });
    expect(session.aal).toBe('aal1');
    expect(session.mfa).toEqual({ outcome: 'challenge' });
    expect(session.authTime).toBeUndefined();
  });
  it('closes if the approved-session lookup fails', async () => {
    mockClient.query.mockRejectedValue(new Error('TEST_DB_UNAVAILABLE'));
    const req = new Request('https://admin.cobil.kr/api/admin/action', { headers: { authorization: `Bearer ${mockToken}` } });
    await expect(authenticateOperator(req)).rejects.toMatchObject({ status: 503, code: 'AUTH_UNAVAILABLE' });
    expect(mockClient.release).toHaveBeenCalledTimes(1);
  });
  it('does not extend server step-up freshness through a later direct GoTrue challenge', async () => {
    vi.mocked(verifyAccessToken).mockResolvedValue({ id: validUid, payload: { aal: 'aal2', session_id: sessionId,
      amr: [{ method: 'totp', timestamp: 1800000000 }] } } as any);
    const req = new Request('https://admin.cobil.kr/api/admin/action', { headers: { authorization: `Bearer ${mockToken}` } });
    expect((await authenticateOperator(req)).authTime).toBe(1700000050);
  });
});
