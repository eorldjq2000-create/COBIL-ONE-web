import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asApp, closeInvites, createDbInvite, newInvite, openInvites, writeCounts, type InviteEnv,
} from './fixtures/pgr4_i_db';

describe('PGR4-I invitation database boundaries', () => {
  let env: InviteEnv;
  beforeAll(async () => { env = await openInvites(); });
  afterAll(async () => { await closeInvites(env); });

  it('forces company RLS, SELECT only, and grants only the three public entry points', async () => {
    const relation = await env.admin.query(`SELECT relrowsecurity, relforcerowsecurity
      FROM pg_class WHERE oid = 'app.member_invite'::regclass`);
    expect(relation.rows[0]).toEqual({ relrowsecurity: true, relforcerowsecurity: true });
    for (const privilege of ['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE']) {
      const result = await env.admin.query(
        "SELECT has_table_privilege('cobil_app', 'app.member_invite', $1) AS allowed", [privilege]);
      expect(result.rows[0].allowed).toBe(false);
    }
    const functions = ['create_invite(text,uuid,bytea,integer)', 'revoke_invite(uuid)',
      'accept_invite(bytea,uuid,text,text)'];
    for (const name of functions) {
      const result = await env.admin.query(`SELECT
        has_function_privilege('public', $1, 'EXECUTE') AS public_allowed,
        has_function_privilege('cobil_app', $1, 'EXECUTE') AS app_allowed`, [`app.${name}`]);
      expect(result.rows[0]).toEqual({ public_allowed: false, app_allowed: true });
    }
  });

  it('rejects management without context or permission without any writes', async () => {
    const before = await writeCounts(env);
    for (const user_id of [null, env.seed.userNoPermId]) {
      await expect(asApp(env, user_id, env.seed.companyAId, (client) =>
        client.query('SELECT app.create_invite($1, NULL, $2, 72)',
          ['denied@example.test', newInvite().hash]))).rejects.toMatchObject({ code: '42501' });
      await expect(asApp(env, user_id, env.seed.companyAId, (client) =>
        client.query('SELECT app.revoke_invite($1)', [crypto.randomUUID()])))
        .rejects.toMatchObject({ code: '42501' });
    }
    expect(await writeCounts(env)).toEqual(before);
  });

  it('rejects null and boundary TTLs, malformed emails, and invalid hashes at the DB boundary', async () => {
    const before = await writeCounts(env);
    for (const ttl of [null, 0, 169]) {
      await expect(asApp(env, env.seed.userAId, env.seed.companyAId, (client) =>
        client.query('SELECT app.create_invite($1, NULL, $2, $3)',
          ['ttl@example.test', newInvite().hash, ttl]))).rejects.toMatchObject({ code: '22023' });
    }
    for (const email of [null, '', '   ', '@example.test', 'missing-at']) {
      await expect(asApp(env, env.seed.userAId, env.seed.companyAId, (client) =>
        client.query('SELECT app.create_invite($1, NULL, $2, 72)', [email, newInvite().hash])))
        .rejects.toMatchObject({ code: '22023' });
    }
    for (const hash of [null, Buffer.alloc(0), Buffer.alloc(31)]) {
      await expect(asApp(env, env.seed.userAId, env.seed.companyAId, (client) =>
        client.query('SELECT app.create_invite($1, NULL, $2, 72)', ['hash@example.test', hash])))
        .rejects.toMatchObject({ code: '22023' });
    }
    expect(await writeCounts(env)).toEqual(before);
  });

  it('enforces one PENDING normalized email per company, including concurrent calls', async () => {
    const email = 'pending@example.test';
    const outcomes = await Promise.allSettled([
      createDbInvite(env, email), createDbInvite(env, email.toUpperCase()),
    ]);
    expect(outcomes.filter((item) => item.status === 'fulfilled')).toHaveLength(1);
    expect(outcomes.find((item) => item.status === 'rejected'))
      .toMatchObject({ reason: { code: '23505' } });
    await asApp(env, env.seed.userBId, env.seed.companyBId, (client) =>
      client.query('SELECT app.create_invite($1, NULL, $2, 1)', [email, newInvite().hash]));
    const hidden = await asApp(env, null, null, (client) => client.query('SELECT * FROM app.member_invite'));
    expect(hidden.rows).toHaveLength(0);
    const visible = await asApp(env, env.seed.userAId, env.seed.companyAId,
      (client) => client.query('SELECT company_id FROM app.member_invite'));
    expect(visible.rows.length).toBeGreaterThan(0);
    expect(visible.rows.every((row) => row.company_id === env.seed.companyAId)).toBe(true);
  });

  it('rejects foreign organization IDs and cross-company revocation', async () => {
    const org = crypto.randomUUID();
    await env.admin.query(`INSERT INTO app.org_unit(id, company_id, code, name)
      VALUES ($1, $2, 'OTHER', 'Other organization')`, [org, env.seed.companyBId]);
    await expect(createDbInvite(env, 'org@example.test', org)).rejects.toMatchObject({ code: '22023' });
    const invite = await createDbInvite(env, 'private@example.test');
    await expect(asApp(env, env.seed.userBId, env.seed.companyBId, (client) =>
      client.query('SELECT app.revoke_invite($1)', [invite.id])))
      .rejects.toMatchObject({ code: 'P0002' });
    const result = await env.admin.query('SELECT status FROM app.member_invite WHERE id = $1', [invite.id]);
    expect(result.rows[0].status).toBe('PENDING');
  });
});
