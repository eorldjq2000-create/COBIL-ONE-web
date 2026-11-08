import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initW4, closeW4, counts, type W4Env } from './fixtures/w4_a_db';
import { callW4, submission } from './fixtures/w4_a_api';

describe('W4 A HTTP: real source validation and fail-closed integration', () => {
  let env: W4Env;
  beforeEach(async () => { env = await initW4(); });
  afterEach(async () => { await closeW4(env); });

  it('rejects a client amount below the actual order with zero committed DML', async () => {
    const before = await counts(env);
    const res = await callW4(env, 'submit', { ...submission(env), amount_krw: '1' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('SOURCE_AMOUNT_MISMATCH');
    expect(await counts(env)).toEqual(before);
  });

  it('rejects a nonexistent or other-company source with zero committed DML', async () => {
    const before = await counts(env);
    const res = await callW4(env, 'submit', { ...submission(env), document_id: randomUUID() });
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('SOURCE_NOT_FOUND');
    expect(await counts(env)).toEqual(before);
    const foreign = await callW4(env, 'submit', submission(env), {
      token: await import('./fixtures/pgr3_0_fixture').then(m => m.createTestToken(env.seed.userBId)),
      companyId: env.seed.companyBId, branchId: null,
    });
    expect(foreign.status).toBe(404);
    expect(foreign.body.error.code).toBe('SOURCE_NOT_FOUND');
    expect(await counts(env)).toEqual(before);
  });

  it('rejects a member lacking source submit permission with zero committed DML', async () => {
    const before = await counts(env);
    const res = await callW4(env, 'submit', submission(env), { token: env.tokenNoPerm });
    expect(res.status).toBe(403);
    expect(await counts(env)).toEqual(before);
  });

  it('blocks a valid order until P completion and C freeze/access guards have joined', async () => {
    const before = await counts(env);
    const res = await callW4(env, 'submit', submission(env));
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('APPROVAL_INTEGRATION_REQUIRED');
    expect(await counts(env)).toEqual(before);
  });
});
