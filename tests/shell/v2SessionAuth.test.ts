import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import { NextRequest } from 'next/server';
import * as jose from 'jose';
import crypto from 'node:crypto';
import { COMPANY_Y, resetShellDb } from './shellDbMocks';

const { mockAdminDb } = vi.hoisted(() => {
  const docSnapshot = {
    exists: true,
    data: () => ({
      company_code: 'COMP_A',
      role: 'master',
      status: 'ACTIVE',
      branches: ['본사', '지점A'],
    }),
  };

  const createCollection = () => ({
    doc: () => ({
      get: vi.fn().mockResolvedValue(docSnapshot),
      set: vi.fn().mockResolvedValue(undefined),
      update: vi.fn().mockResolvedValue(undefined),
      collection: () => ({
        doc: () => ({
          get: vi.fn().mockResolvedValue(docSnapshot),
          update: vi.fn().mockResolvedValue(undefined),
        }),
        where: () => ({
          get: vi.fn().mockResolvedValue({ docs: [] }),
        }),
        get: vi.fn().mockResolvedValue({ docs: [] }),
      }),
    }),
    where: () => ({
      where: () => ({ get: vi.fn().mockResolvedValue({ docs: [] }) }),
      get: vi.fn().mockResolvedValue({ docs: [] }),
    }),
    get: vi.fn().mockResolvedValue({ docs: [] }),
  });

  return { mockAdminDb: { collection: createCollection } };
});

vi.mock('@/lib/firebase-admin', () => ({
  getAdminDb: vi.fn(() => mockAdminDb),
  adminDb: mockAdminDb,
}));

vi.mock('@/lib/api-auth', () => ({
  verifyUser: vi.fn().mockResolvedValue({ error: 'Unauthorized', status: 401 }),
}));

vi.mock('@/lib/billing/seatPolicy.server', () => ({
  loadSeatState: vi.fn().mockResolvedValue({
    companyData: { seat_assignment_started_at: '2026-10-03', status: 'ACTIVE' },
    seatModules: [],
    headcount: 1,
    table: { state: 'ACTIVE', joinCap: 10, modules: {} },
    tally: {},
  }),
}));

vi.mock('@/lib/billing/seatPolicy', () => ({
  MODULE_IDS: [],
  getEffectiveAccess: vi.fn().mockReturnValue([]),
}));

vi.mock('@/app/api/companies/branches/handlers/getBranchesHandler', () => ({
  handleGetBranches: vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ branches: ['본사'] }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    })
  ),
}));

import { GET as getSeatStatus } from '@/app/api/company/seat-status/route';
import { GET as getBranches } from '@/app/api/companies/branches/route';

describe('V2 Session Bearer Authentication Guard for Shell Endpoints', () => {
  let privateKey: jose.KeyLike;
  const testIssuer = 'https://auth.cobil.test';
  const testAudience = 'authenticated';

  beforeEach(() => resetShellDb());
  afterAll(() => vi.unstubAllEnvs());

  beforeAll(async () => {
    const { publicKey, privateKey: privKey } = await jose.generateKeyPair('RS256');
    privateKey = privKey;
    const publicKeyPem = await jose.exportSPKI(publicKey);

    vi.stubEnv('SUPABASE_JWKS_URL', '');
    vi.stubEnv('AUTH_PUBLIC_KEY_PEM', publicKeyPem);
    vi.stubEnv('SUPABASE_JWT_ISSUER', testIssuer);
    vi.stubEnv('SUPABASE_JWT_AUD', testAudience);
  });

  async function createV2Token(uid: string, company_code = 'COMP_X') {
    return new jose.SignJWT({
      email: 'user@example.com',
      company_code,
      role: 'master',
      user_metadata: { company_code },
    })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(uid)
      .setAudience(testAudience)
      .setIssuer(testIssuer)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
  }

  it('GET /api/company/seat-status: v2 세션(Bearer)으로 호출 시 401이 아니어야 한다', async () => {
    const uid = crypto.randomUUID();
    const token = await createV2Token(uid);

    const req = new NextRequest('http://localhost:3000/api/company/seat-status', {
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    const res = await getSeatStatus(req);
    expect(res.status).not.toBe(401);
    expect(res.status).toBe(200);
  });

  it('GET /api/companies/branches: v2 세션(Bearer)으로 호출 시 401이 아니어야 한다', async () => {
    const uid = crypto.randomUUID();
    const token = await createV2Token(uid);

    const req = new NextRequest('http://localhost:3000/api/companies/branches', {
      headers: {
        authorization: `Bearer ${token}`,
      },
    });

    const res = await getBranches(req);
    expect(res.status).not.toBe(401);
    expect(res.status).toBe(200);
  });

  it('인증 헤더가 없을 때는 401이어야 한다 (보안 불변식)', async () => {
    const req = new NextRequest('http://localhost:3000/api/company/seat-status');
    const res = await getSeatStatus(req);
    expect(res.status).toBe(401);

    const reqBranches = new NextRequest('http://localhost:3000/api/companies/branches');
    const resBranches = await getBranches(reqBranches);
    expect(resBranches.status).toBe(401);
  });

  it.each([{ 'x-company-code': 'COMP_Y' }, { 'x-company-id': COMPANY_Y }])('실제 서명한 Bearer도 위조 회사 헤더 %j는 403이다', async headers => {
    const token = await createV2Token(crypto.randomUUID());
    for (const [path, handler] of [
      ['/api/company/seat-status', getSeatStatus], ['/api/companies/branches', getBranches],
    ] as const) {
      const response = await handler(new NextRequest(`http://localhost${path}`, {
        headers: { authorization: `Bearer ${token}`, ...headers },
      }));
      expect(response.status).toBe(403);
    }
  });
});
