import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { authenticateOperator, ACCESS_COOKIE } from './operatorAuth';
import { verifyAccessToken } from '../../../../src/server/auth/verifyAccessToken';
import { getPool } from '../../../../src/server/db/pool';
import { resolveIdentity } from '../../../../src/server/auth/resolveIdentity';

vi.mock('../../../../src/server/db/pool', () => ({
  getPool: vi.fn(),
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
  const mockToken = 'header.payload.signature';
  let mockClient: any;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.SUPABASE_JWT_ISSUER = 'https://supabase.local/auth/v1';
    process.env.AUTH_PUBLIC_KEY_PEM = '-----BEGIN PUBLIC KEY-----\nMOCK\n-----END PUBLIC KEY-----';

    mockClient = {
      query: vi.fn(),
      release: vi.fn(),
    };
    vi.mocked(getPool).mockReturnValue({
      connect: vi.fn().mockResolvedValue(mockClient),
    } as any);

    vi.mocked(verifyAccessToken).mockResolvedValue({
      id: validUid,
      payload: { aal: 'aal2', amr: [{ method: 'totp', timestamp: 1700000000 }] },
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
    expect(getPool).not.toHaveBeenCalled();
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
    expect(getPool).not.toHaveBeenCalled();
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
});
