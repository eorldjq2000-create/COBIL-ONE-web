import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { initW4, closeW4, counts, seedPending, type W4Env } from './fixtures/w4_a_db';
import { callW4, decision, definitionInput, submission } from './fixtures/w4_a_api';

describe('W4 A forms: versioning and evidence validation', () => {
  let env: W4Env;
  beforeEach(async () => { env = await initW4(); });
  afterEach(async () => { await closeW4(env); });

  it('creates the definition, steps and form in a single version and returns only allowed fields', async () => {
    const res = await callW4(env, 'definition', definitionInput(env));
    expect(res.status).toBe(201);
    expect(res.body.version_no).toBe(2);
    expect(res.body).not.toHaveProperty('condition_snapshot');
    const detail = await callW4(env, 'form', undefined, { id: res.body.id });
    expect(detail.status).toBe(200);
    expect(detail.body.form).toEqual({ fields: [], signature_required: false });
    const rows = await env.admin.query('SELECT count(*)::int AS n FROM app.approval_definition_step WHERE definition_id=$1', [res.body.id]);
    expect(rows.rows[0].n).toBe(1);
  });

  it('rejects a persisted snapshot whose required consent was removed before an approval', async () => {
    const pending = await seedPending(env);
    pending.snapshot.form = { fields: [{ key: 'consent', type: 'CONSENT', required: true }], signature_required: false };
    pending.snapshot.form_data = { consent: false };
    const changed = await env.admin.query('UPDATE app.approval_instance SET condition_snapshot=$2 WHERE id=$1 RETURNING row_version', [pending.id, JSON.stringify(pending.snapshot)]);
    const before = await counts(env);
    const res = await callW4(env, 'act', decision(pending.id, Number(changed.rows[0].row_version)), { token: env.tokenB });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('APPROVAL_SNAPSHOT_INVALID');
    expect(await counts(env)).toEqual(before);
  });

  it.each([{}, { consent: false }, { consent: true, extra: 'discarded?' }])('rejects missing/false consent and extra form values: %j', async formData => {
    const input = { ...definitionInput(env), form: {
      fields: [{ key: 'consent', type: 'CONSENT', required: true }], signature_required: false,
    } };
    expect((await callW4(env, 'definition', input)).status).toBe(201);
    const before = await counts(env);
    const res = await callW4(env, 'submit', { ...submission(env), form_data: formData });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('APPROVAL_FORM_INVALID');
    expect(await counts(env)).toEqual(before);
  });
});
