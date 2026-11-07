import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  asApp, closeInvites, createDbInvite, newInvite, openInvites, writeCounts, type InviteEnv,
} from './fixtures/pgr4_i_db';

describe('PGR4-I atomic invitation acceptance', () => {
  let env: InviteEnv;
  beforeAll(async () => { env = await openInvites(); });
  afterAll(async () => { await closeInvites(env); });

  async function accept(hash: Buffer | null, user_id: string | null, email: string | null,
    display_name: string | null = 'New member') {
    return asApp(env, null, null, async (client) => {
      const result = await client.query('SELECT app.accept_invite($1, $2, $3, $4) AS result',
        [hash, user_id, email, display_name]);
      return result.rows[0].result;
    });
  }

  it('creates ACTIVE member and membership on the KST date without begin_request', async () => {
    const org = crypto.randomUUID();
    await env.admin.query(`INSERT INTO app.org_unit(id, company_id, code, name)
      VALUES ($1, $2, 'INVITE', 'Invite organization')`, [org, env.seed.companyAId]);
    const invite = await createDbInvite(env, 'Mixed.Case@Example.Test', org);
    const user_id = crypto.randomUUID();
    const result = await accept(invite.hash, user_id, 'mixed.case@example.test');
    expect(result).toMatchObject({ ok: true, company_id: env.seed.companyAId });
    const rows = await env.admin.query(`SELECT m.auth_user_id, m.status AS member_status,
      ms.status, ms.org_unit_id, ms.valid_from = (clock_timestamp() AT TIME ZONE 'Asia/Seoul')::date AS kst,
      i.status AS invite_status, i.accepted_at, i.accepted_member_id
      FROM app.member m JOIN app.membership ms ON ms.member_id = m.id
      JOIN app.member_invite i ON i.accepted_member_id = m.id
      WHERE m.id = $1 AND ms.id = $2 AND i.id = $3`,
    [result.member_id, result.membership_id, invite.id]);
    expect(rows.rows[0]).toMatchObject({ auth_user_id: user_id, member_status: 'ACTIVE',
      status: 'ACTIVE', org_unit_id: org, kst: true, invite_status: 'ACCEPTED',
      accepted_member_id: result.member_id });
    expect(rows.rows[0].accepted_at).toBeInstanceOf(Date);
    const identity = await asApp(env, null, null,
      (client) => client.query('SELECT app.resolve_identity($1) AS identity', [user_id]));
    expect(identity.rows[0].identity.memberships)
      .toContainEqual(expect.objectContaining({ company_id: env.seed.companyAId, member_id: result.member_id }));
  });

  it('returns the same invalid result for mismatched, unknown, expired, revoked and consumed tokens', async () => {
    const invite = await createDbInvite(env, 'invalid@example.test');
    const before = await writeCounts(env);
    const invalid = { ok: false, error: 'INVITE_INVALID' };
    expect(await accept(invite.hash, crypto.randomUUID(), 'someoneelse@example.test')).toEqual(invalid);
    expect(await accept(newInvite().hash, crypto.randomUUID(), invite.email)).toEqual(invalid);
    expect(await accept(null, crypto.randomUUID(), invite.email)).toEqual(invalid);
    for (const [user_id, email, name] of [
      [null, invite.email, 'Name'], [crypto.randomUUID(), null, 'Name'],
      [crypto.randomUUID(), invite.email, null], [crypto.randomUUID(), invite.email, '  '],
      [crypto.randomUUID(), invite.email, 'n'.repeat(101)],
    ]) {
      expect(await accept(invite.hash, user_id, email, name)).toEqual(invalid);
    }
    expect(await writeCounts(env)).toEqual(before);
    await env.admin.query("UPDATE app.member_invite SET expires_at = clock_timestamp() - interval '1 second' WHERE id = $1",
      [invite.id]);
    expect(await accept(invite.hash, crypto.randomUUID(), invite.email)).toEqual(invalid);
    const revoked = await createDbInvite(env, 'revoked@example.test');
    await asApp(env, env.seed.userAId, env.seed.companyAId,
      (client) => client.query('SELECT app.revoke_invite($1)', [revoked.id]));
    expect(await accept(revoked.hash, crypto.randomUUID(), revoked.email)).toEqual(invalid);
    const consumed = await createDbInvite(env, 'consumed@example.test');
    const user_id = crypto.randomUUID();
    expect(await accept(consumed.hash, user_id, consumed.email)).toMatchObject({ ok: true });
    const after = await writeCounts(env);
    expect(await accept(consumed.hash, user_id, consumed.email)).toEqual(invalid);
    expect(await writeCounts(env)).toEqual(after);
  });

  it('allows exactly one concurrent acceptance and reuses a member for later invitations', async () => {
    const invite = await createDbInvite(env, 'race@example.test');
    const user_id = crypto.randomUUID();
    const outcomes = await Promise.all([
      accept(invite.hash, user_id, invite.email), accept(invite.hash, user_id, invite.email),
    ]);
    expect(outcomes.filter((result) => result.ok)).toHaveLength(1);
    expect(outcomes.filter((result) => !result.ok)).toEqual([{ ok: false, error: 'INVITE_INVALID' }]);
    const first = outcomes.find((result) => result.ok);
    const next = await createDbInvite(env, invite.email);
    const result = await accept(next.hash, user_id, next.email);
    expect(result).toMatchObject({ ok: true, member_id: first.member_id });
    expect(result.membership_id).not.toBe(first.membership_id);
    const counts = await env.admin.query(`SELECT
      (SELECT count(*)::int FROM app.member WHERE company_id = $1 AND auth_user_id = $2) AS members,
      (SELECT count(*)::int FROM app.membership WHERE member_id = $3 AND status = 'ACTIVE') AS memberships`,
    [env.seed.companyAId, user_id, result.member_id]);
    expect(counts.rows[0]).toEqual({ members: 1, memberships: 2 });
  });

  it('rolls back member creation when membership insertion fails', async () => {
    const invite = await createDbInvite(env, 'rollback@example.test');
    const user_id = crypto.randomUUID();
    const before = await writeCounts(env);
    await env.admin.query(`CREATE FUNCTION public.pgr4_i_fail() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'membership insertion failed'; END $$;
      CREATE TRIGGER pgr4_i_fail BEFORE INSERT ON app.membership
      FOR EACH ROW EXECUTE FUNCTION public.pgr4_i_fail()`);
    try {
      await expect(accept(invite.hash, user_id, invite.email)).rejects.toThrow('membership insertion failed');
      expect(await writeCounts(env)).toEqual(before);
      const row = await env.admin.query('SELECT status FROM app.member_invite WHERE id = $1', [invite.id]);
      expect(row.rows[0].status).toBe('PENDING');
    } finally {
      await env.admin.query('DROP TRIGGER pgr4_i_fail ON app.membership; DROP FUNCTION public.pgr4_i_fail()');
    }
    expect(await accept(invite.hash, user_id, invite.email)).toMatchObject({ ok: true });
  });
});
