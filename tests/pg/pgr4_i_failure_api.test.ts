import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { acceptInvite, issuedInvite, requestAccept } from './fixtures/pgr4_i_api';
import { closeInvites, openInvites, writeCounts, type InviteEnv } from './fixtures/pgr4_i_db';
import { createTestToken } from './fixtures/pgr3_0_fixture';

describe('PGR4-I acceptance failure safety', () => {
  let env: InviteEnv;
  beforeAll(async () => { env = await openInvites(); });
  afterAll(async () => { await closeInvites(env); });

  it('rolls back failures and returns a fixed 500 without SQL details or token material', async () => {
    const invite = await issuedInvite(env);
    const before = await writeCounts(env);
    await env.admin.query(`CREATE FUNCTION public.pgr4_i_api_fail() RETURNS trigger LANGUAGE plpgsql AS
      $$ BEGIN RAISE EXCEPTION 'private database details'; END $$;
      CREATE TRIGGER pgr4_i_api_fail BEFORE INSERT ON app.membership
      FOR EACH ROW EXECUTE FUNCTION public.pgr4_i_api_fail()`);
    try {
      const response = await requestAccept(invite.token, invite.email);
      expect(response.status).toBe(500);
      expect(await response.json()).toEqual({ error: {
        code: 'INTERNAL_SERVER_ERROR', message: '서버 내부 오류가 발생했습니다',
      } });
      expect(await writeCounts(env)).toEqual(before);
      const row = await env.admin.query('SELECT status FROM app.member_invite WHERE id = $1', [invite.invite_id]);
      expect(row.rows[0].status).toBe('PENDING');
    } finally {
      await env.admin.query('DROP TRIGGER pgr4_i_api_fail ON app.membership; DROP FUNCTION public.pgr4_i_api_fail()');
    }
    expect((await requestAccept(invite.token, invite.email)).status).toBe(201);
  });

  it('does not reuse a token across companies even when malicious company headers are supplied', async () => {
    const invite = await issuedInvite(env);
    const jwt = await createTestToken(crypto.randomUUID(), { email: invite.email });
    const response = await acceptInvite(new Request('http://localhost/api/v2/invites/accept', {
      method: 'POST', headers: { authorization: `Bearer ${jwt}`, 'x-company-id': env.seed.companyBId },
      body: JSON.stringify({ token: invite.token, display_name: 'Member' }),
    }));
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ company_id: env.seed.companyAId });
  });
});
