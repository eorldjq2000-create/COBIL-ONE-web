import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as me } from '../../src/app/api/v2/me/route';
import { acceptInvite, issuedInvite, requestAccept, requestRevoke } from './fixtures/pgr4_i_api';
import { closeInvites, openInvites, writeCounts, type InviteEnv } from './fixtures/pgr4_i_db';
import { createTestToken } from './fixtures/pgr3_0_fixture';

describe('PGR4-I invitation acceptance API', () => {
  let env: InviteEnv;
  beforeAll(async () => { env = await openInvites(); });
  afterAll(async () => { await closeInvites(env); });

  it('accepts a mixed-case invitation using only the signed email and exposes the company in /me', async () => {
    const invite = await issuedInvite(env, 'Upper@Example.Test');
    const user_id = crypto.randomUUID();
    const response = await requestAccept(invite.token, invite.email.toLowerCase(), user_id);
    expect(response.status).toBe(201);
    const accepted = await response.json();
    expect(accepted).toMatchObject({ ok: true, company_id: env.seed.companyAId,
      member_id: expect.any(String), membership_id: expect.any(String) });
    const jwt = await createTestToken(user_id, { email: invite.email.toLowerCase() });
    const identity = await me(new Request('http://localhost/api/v2/me', { headers: { authorization: `Bearer ${jwt}` } }));
    expect(identity.status).toBe(200);
    expect((await identity.json()).memberships).toContainEqual(expect.objectContaining({
      companyId: env.seed.companyAId, memberId: accepted.member_id, membershipId: accepted.membership_id,
    }));
    expect((await requestRevoke(env, invite.invite_id)).status).toBe(409);
  });

  it('requires a valid Bearer JWT and a signed email before making any writes', async () => {
    const before = await writeCounts(env);
    const jwt = await createTestToken(crypto.randomUUID(), { email: 'signed@example.test' });
    for (const authorization of [undefined, 'Bearer invalid', `Bearer ${jwt}`]) {
      const response = await acceptInvite(new Request('http://localhost/api/v2/invites/accept', {
        method: 'POST', headers: authorization ? { authorization } : {},
        body: JSON.stringify({ token: 'a'.repeat(43), display_name: 'Name', email: 'spoof@example.test' }),
      }));
      expect(response.status).toBe(authorization === `Bearer ${jwt}` ? 400 : 401);
    }
    const unverified = await createTestToken(crypto.randomUUID());
    const unverifiedResponse = await acceptInvite(new Request('http://localhost/api/v2/invites/accept', {
      method: 'POST', headers: { authorization: `Bearer ${unverified}` },
      body: JSON.stringify({ token: 'a'.repeat(43), display_name: 'Name' }),
    }));
    expect(unverifiedResponse.status).toBe(401);
    expect(await writeCounts(env)).toEqual(before);
  });

  it('returns identical INVITE_INVALID bodies for mismatched, expired, revoked, unknown and consumed tokens', async () => {
    const invite = await issuedInvite(env, 'invalid-api@example.test');
    const user_id = crypto.randomUUID();
    const before = await writeCounts(env);
    const mismatch = await requestAccept(invite.token, 'wrong@example.test', user_id);
    expect(mismatch.status).toBe(400);
    const invalid = await mismatch.json();
    expect(invalid.error.code).toBe('INVITE_INVALID');
    expect(await writeCounts(env)).toEqual(before);
    const unknown = await requestAccept(crypto.randomBytes(32).toString('base64url'), invite.email, user_id);
    expect(unknown.status).toBe(400);
    expect(await unknown.json()).toEqual(invalid);
    await env.admin.query("UPDATE app.member_invite SET expires_at = clock_timestamp() - interval '1 second' WHERE id = $1",
      [invite.invite_id]);
    const expiredBefore = await writeCounts(env);
    const expired = await requestAccept(invite.token, invite.email, user_id);
    expect(expired.status).toBe(400);
    expect(await expired.json()).toEqual(invalid);
    expect(await writeCounts(env)).toEqual(expiredBefore);
    const revoked = await issuedInvite(env, 'revoked-api@example.test');
    expect((await requestRevoke(env, revoked.invite_id)).status).toBe(200);
    const revokedBefore = await writeCounts(env);
    const result = await requestAccept(revoked.token, revoked.email, user_id);
    expect(result.status).toBe(400);
    expect(await result.json()).toEqual(invalid);
    expect(await writeCounts(env)).toEqual(revokedBefore);
    const consumed = await issuedInvite(env, 'consumed-api@example.test');
    expect((await requestAccept(consumed.token, consumed.email, user_id)).status).toBe(201);
    const acceptedBefore = await writeCounts(env);
    const repeated = await requestAccept(consumed.token, consumed.email, user_id);
    expect(repeated.status).toBe(400);
    expect(await repeated.json()).toEqual(invalid);
    expect(await writeCounts(env)).toEqual(acceptedBefore);
  });

  it('allows exactly one HTTP acceptance in parallel', async () => {
    const invite = await issuedInvite(env);
    const user_id = crypto.randomUUID();
    const responses = await Promise.all([
      requestAccept(invite.token, invite.email, user_id), requestAccept(invite.token, invite.email, user_id),
    ]);
    expect(responses.map((response) => response.status).sort()).toEqual([201, 400]);
    const counts = await env.admin.query(`SELECT count(*)::int AS count FROM app.membership ms
      JOIN app.member m ON m.id = ms.member_id WHERE m.auth_user_id = $1`, [user_id]);
    expect(counts.rows[0].count).toBe(1);
  });

  it('reuses an existing company member while adding one ACTIVE membership', async () => {
    const invite = await issuedInvite(env, 'existing@example.test');
    const before = await writeCounts(env);
    const response = await requestAccept(invite.token, invite.email, env.seed.userAId);
    expect(response.status).toBe(201);
    expect(await response.json()).toMatchObject({ member_id: env.seed.memberAId });
    const after = await writeCounts(env);
    expect(after.members).toBe(before.members);
    expect(after.memberships).toBe(before.memberships + 1);
  });

  it('rejects malformed JSON, blank or oversized names and attempts to override signed identity', async () => {
    const invite = await issuedInvite(env);
    const jwt = await createTestToken(crypto.randomUUID(), { email: invite.email });
    const before = await writeCounts(env);
    for (const body of ['{', 'null', '{}', ...[
      { token: invite.token, display_name: '' }, { token: invite.token, display_name: '   ' },
      { token: invite.token, display_name: 'n'.repeat(101) },
      { token: invite.token, display_name: 'Name', auth_user_id: env.seed.userAId },
      { token: invite.token, display_name: 'Name', email: invite.email },
    ].map((input) => JSON.stringify(input))]) {
      const response = await acceptInvite(new Request('http://localhost/api/v2/invites/accept', {
        method: 'POST', headers: { authorization: `Bearer ${jwt}` }, body,
      }));
      expect(response.status).toBe(400);
    }
    expect(await writeCounts(env)).toEqual(before);
  });
});
