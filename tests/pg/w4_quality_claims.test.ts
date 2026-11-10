import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { POST as createResource, GET as getList } from '../../src/app/api/v2/r/[resource]/route';
import { POST as transitionResource } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { initQualityFinanceDb, registerQualityFinance } from './fixtures/pgr3_5_db';
import { createTestToken, makeReq, cleanupTestDb, type TestEnv } from './fixtures/pgr3_0_fixture';

describe('W4 Quality Claims PG Integration', () => {
  let env: TestEnv;
  let token: string;

  beforeAll(async () => {
    registerQualityFinance();
    env = await initQualityFinanceDb();
    token = await createTestToken(env.seed.userAId);
  });

  afterAll(async () => {
    await cleanupTestDb(env?.testDbName);
  });

  it('should fetch claims from /api/v2/r/quality-claims and transition status on resolve', async () => {
    // 1. GET /api/v2/r/quality-claims
    const claimsRes = await getList(
      makeReq({
        method: 'GET',
        url: '/api/v2/r/quality-claims',
        token,
        companyId: env.seed.companyAId,
      }),
      { params: Promise.resolve({ resource: 'quality-claims' }) }
    );
    expect(claimsRes.status).toBe(200);

    // 2. POST /api/v2/r/quality-claims
    const claimNo = `CLM-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const createClaimRes = await createResource(
      makeReq({
        method: 'POST',
        url: '/api/v2/r/quality-claims',
        token,
        companyId: env.seed.companyAId,
        body: {
          claim_no: claimNo,
          claim_type: 'CUSTOMER',
          party_id: env.seed.partyId,
          defect_description: '도색 불량 및 표면 크랙 발생',
        },
      }),
      { params: Promise.resolve({ resource: 'quality-claims' }) }
    );
    expect(createClaimRes.status).toBe(201);
    const createdClaim = await createClaimRes.json();
    expect(createdClaim.id).toBeDefined();
    expect(createdClaim.status).toBe('RECEIVED');

    const id = createdClaim.id;

    // 3. Status Transition to RESOLVED (RECEIVED -> INVESTIGATING -> ACCEPTED -> RESOLVED)
    await transitionResource(
      makeReq({
        method: 'POST',
        url: `/api/v2/r/quality-claims/${id}/transition`,
        token,
        companyId: env.seed.companyAId,
        body: { from: 'RECEIVED', to: 'INVESTIGATING' },
      }),
      { params: Promise.resolve({ resource: 'quality-claims', id }) }
    );

    await transitionResource(
      makeReq({
        method: 'POST',
        url: `/api/v2/r/quality-claims/${id}/transition`,
        token,
        companyId: env.seed.companyAId,
        body: { from: 'INVESTIGATING', to: 'ACCEPTED' },
      }),
      { params: Promise.resolve({ resource: 'quality-claims', id }) }
    );

    const resolveClaimRes = await transitionResource(
      makeReq({
        method: 'POST',
        url: `/api/v2/r/quality-claims/${id}/transition`,
        token,
        companyId: env.seed.companyAId,
        body: { from: 'ACCEPTED', to: 'RESOLVED' },
      }),
      { params: Promise.resolve({ resource: 'quality-claims', id }) }
    );

    expect(resolveClaimRes.status).toBe(200);
    const resolveBody = await resolveClaimRes.json();
    expect(resolveBody.status).toBe('RESOLVED');
  });
});
