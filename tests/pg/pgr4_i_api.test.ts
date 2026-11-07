import crypto from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createInvite, issuedInvite, requestCreate, requestRevoke } from './fixtures/pgr4_i_api';
import { closeInvites, openInvites, writeCounts, type InviteEnv } from './fixtures/pgr4_i_db';
import { createTestToken, makeReq } from './fixtures/pgr3_0_fixture';

describe('PGR4-I invitation management API', () => {
  let env: InviteEnv;
  beforeAll(async () => { env = await openInvites(); });
  afterAll(async () => { await closeInvites(env); });

  it('returns a 32-byte token once, stores only its hash, and never persists or logs the token', async () => {
    const log = vi.spyOn(console, 'log');
    const warn = vi.spyOn(console, 'warn');
    const error = vi.spyOn(console, 'error');
    try {
      const email = 'Once@Example.Test';
      const idemKey = crypto.randomUUID();
      const response = await requestCreate(env, { email }, { idemKey });
      expect(response.status).toBe(201);
      const body = await response.json();
      expect(body).toEqual({ invite_id: expect.any(String), token: expect.any(String), expires_at: expect.any(String) });
      expect(body.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(Buffer.from(body.token, 'base64url')).toHaveLength(32);
      const stored = await env.admin.query('SELECT * FROM app.member_invite WHERE id = $1', [body.invite_id]);
      expect(stored.rows[0]).toMatchObject({ email_lower: email.toLowerCase(), invited_by: env.seed.memberAId,
        token_hash: crypto.createHash('sha256').update(body.token).digest(), status: 'PENDING' });
      expect(stored.rows[0].expires_at.toISOString()).toBe(body.expires_at);
      expect(stored.rows[0].expires_at.getTime() - stored.rows[0].created_at.getTime()).toBeCloseTo(72 * 3600000, -2);
      const before = await writeCounts(env);
      const replay = await requestCreate(env, { email }, { idemKey });
      expect(replay.status).toBe(409);
      expect((await replay.json()).error.code).toBe('ALREADY_PROCESSED');
      expect(await writeCounts(env)).toEqual(before);
      for (const table of ['member_invite', 'outbox_event', 'audit_event']) {
        const rows = await env.admin.query(`SELECT row_to_json(r)::text AS text FROM app.${table} r`);
        for (const row of rows.rows) expect(row.text).not.toContain(body.token);
      }
      const record = await env.admin.query(`SELECT payload FROM app.outbox_event
        WHERE company_id = $1 AND topic = 'idempotency' AND dedupe_key = $2`, [env.seed.companyAId, idemKey]);
      expect(record.rows[0].payload.responseBody).toEqual({ stored: false });
      expect(JSON.stringify([...log.mock.calls, ...warn.mock.calls, ...error.mock.calls])).not.toContain(body.token);
    } finally {
      log.mockRestore(); warn.mockRestore(); error.mockRestore();
    }
  });

  it('rejects an unprivileged member with 403 and no writes', async () => {
    const before = await writeCounts(env);
    const response = await requestCreate(env, { email: 'forbidden@example.test' }, { user_id: env.seed.userNoPermId });
    expect(response.status).toBe(403);
    expect(await writeCounts(env)).toEqual(before);
  });

  it('requires authentication, company and an idempotency key', async () => {
    const body = { email: 'headers@example.test' };
    const token = await createTestToken(env.seed.userAId);
    expect((await createInvite(makeReq({ method: 'POST', url: '/api/v2/invites', body,
      companyId: env.seed.companyAId }))).status).toBe(401);
    expect((await createInvite(makeReq({ method: 'POST', url: '/api/v2/invites', body, token }))).status).toBe(400);
    expect((await createInvite(new Request('http://localhost/api/v2/invites', { method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'x-company-id': env.seed.companyAId },
      body: JSON.stringify(body) }))).status).toBe(400);
  });

  it('returns 409 for a duplicate PENDING email after case and surrounding-space normalization', async () => {
    const email = 'duplicate@example.test';
    expect((await requestCreate(env, { email })).status).toBe(201);
    const before = await writeCounts(env);
    expect((await requestCreate(env, { email: `  ${email.toUpperCase()}  ` })).status).toBe(409);
    expect(await writeCounts(env)).toEqual(before);
  });

  it('rejects invalid TTLs, emails and organization IDs without writes', async () => {
    const before = await writeCounts(env);
    for (const ttl_hours of [0, 169, null, 1.5, '72']) {
      expect((await requestCreate(env, { email: 'ttl@example.test', ttl_hours })).status).toBe(400);
    }
    for (const email of ['', '  ', null, 'no-at', '@example.test', 'a@b@example.test', 'name%2C@example.test,second@example.test']) {
      expect((await requestCreate(env, { email })).status).toBe(400);
    }
    expect((await requestCreate(env, { email: 'org@example.test', org_unit_id: crypto.randomUUID() })).status).toBe(400);
    expect((await requestCreate(env, { email: 'extra@example.test', company_id: env.seed.companyBId })).status).toBe(400);
    expect(await writeCounts(env)).toEqual(before);
  });

  it.each([1, 168])('accepts the inclusive TTL boundary %i', async (ttl_hours) => {
    const result = await requestCreate(env, { email: `ttl-${ttl_hours}@example.test`, ttl_hours });
    expect(result.status).toBe(201);
  });

  it('revokes only a PENDING invitation in the current company and releases its email slot', async () => {
    const invite = await issuedInvite(env, 'revoke@example.test');
    const before = await writeCounts(env);
    expect((await requestRevoke(env, invite.invite_id, { user_id: env.seed.userNoPermId })).status).toBe(403);
    expect((await requestRevoke(env, invite.invite_id,
      { user_id: env.seed.userBId, company_id: env.seed.companyBId })).status).toBe(404);
    expect((await requestRevoke(env, 'invalid-id')).status).toBe(400);
    expect((await requestRevoke(env, crypto.randomUUID())).status).toBe(404);
    expect(await writeCounts(env)).toEqual(before);
    expect((await requestRevoke(env, invite.invite_id)).status).toBe(200);
    const row = await env.admin.query('SELECT status, revoked_at FROM app.member_invite WHERE id = $1', [invite.invite_id]);
    expect(row.rows[0]).toEqual({ status: 'REVOKED', revoked_at: expect.any(Date) });
    expect((await requestRevoke(env, invite.invite_id)).status).toBe(409);
    expect((await requestCreate(env, { email: invite.email })).status).toBe(201);
  });
});
