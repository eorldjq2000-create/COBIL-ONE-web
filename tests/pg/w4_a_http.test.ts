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

  it('rejects malformed HTTP inputs rather than coercing or discarding them', async () => {
    const before = await counts(env);
    const invalid = [
      { document_type: '' }, { document_type: null }, { document_type: 'purchase_order' },
      { document_id: `${env.orderId}%2C${env.orderId}` }, { document_id: ` ${env.orderId}` },
      { amount_krw: -1 }, { amount_krw: 0.1 }, { amount_krw: '9223372036854775808' },
      { amount_krw: null }, { document_version: 0 }, { requester_id: env.memberBId },
      { attachment_ids: [env.orderId, env.orderId.toUpperCase()] },
    ];
    for (const change of invalid) {
      const res = await callW4(env, 'submit', { ...submission(env), ...change });
      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    expect(await counts(env)).toEqual(before);
  });

  it('does not silently repair source sums, currency or stale versions', async () => {
    const stale = await callW4(env, 'submit', { ...submission(env), document_version: 2 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('SOURCE_VERSION_CONFLICT');
    await env.admin.query('UPDATE app.purchase_order SET total_amount_krw=1 WHERE id=$1', [env.orderId]);
    const before = await counts(env);
    const invalid = await callW4(env, 'submit', submission(env));
    expect(invalid.status).toBe(409);
    expect(invalid.body.error.code).toBe('SOURCE_AMOUNT_INVALID');
    expect(await counts(env)).toEqual(before);
    await env.admin.query("UPDATE app.purchase_order SET currency_code='USD' WHERE id=$1", [env.orderId]);
    const currency = await callW4(env, 'submit', submission(env));
    expect(currency.status).toBe(409);
    expect(currency.body.error.code).toBe('SOURCE_CURRENCY_UNSUPPORTED');
  });

  it.each(['STOCKTAKE', 'EXPENSE', 'PAYROLL', 'GENERIC_DOC'])('blocks unjoined %s sources rather than approving no-op work', async documentType => {
    const before = await counts(env);
    const res = await callW4(env, 'submit', { ...submission(env), document_type: documentType });
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('APPROVAL_SOURCE_UNSUPPORTED');
    expect(await counts(env)).toEqual(before);
  });
});
