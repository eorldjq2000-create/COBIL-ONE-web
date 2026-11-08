import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { randomBytes, randomUUID } from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, type SeedData } from './fixtures/seed';
import { setupAuthEnv, createTestToken, seedPlatformOperators } from './fixtures/pgr2a_seed';
import { setPool, closePool } from '../../src/server/db/pool';
import { verifyAdmin as resultEntry } from '../../apps/admin/src/lib/api-auth';
import { verifyAdmin as sessionEntry } from '../../apps/admin/src/lib/auth/verifyAdmin';
import { GET as me } from '../../apps/admin/src/app/api/v2/operator/me/route';
import { GET as context } from '../../apps/admin/src/app/api/v2/operator/context/route';

describe('W4 AD-S: signed JWT + real PG operator identity', () => {
  const database = `cobil_pgtest_w4_ad_${randomBytes(4).toString('hex')}`;
  const config = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  const originalEnv = { ...process.env };
  let admin: Client;
  let seed: SeedData;
  let operators: Awaited<ReturnType<typeof seedPlatformOperators>>;
  let created = false;

  beforeAll(async () => {
    await setupAuthEnv();
    delete process.env.SUPABASE_JWKS_URL;
    const cluster = new Client({ ...config, database: 'postgres' });
    await cluster.connect();
    try {
      await cluster.query(`CREATE DATABASE ${database}`);
      created = true;
    } finally {
      await cluster.end();
    }
    await migrate({ database, pgConfig: config });
    setPool({ database });
    admin = new Client({ ...config, database });
    await admin.connect();
    seed = await seedTestData(admin);
    operators = await seedPlatformOperators(admin);
  });

  afterAll(async () => {
    await admin?.end();
    await closePool();
    process.env = originalEnv;
    if (!created) return;
    const cluster = new Client({ ...config, database: 'postgres' });
    await cluster.connect();
    try {
      await cluster.query(`DROP DATABASE ${database} WITH (FORCE)`);
    } finally {
      await cluster.end();
    }
  });

  async function request(uid: string, extra: Record<string, unknown> = {}, path = '/api/admin/system') {
    const token = await createTestToken(uid, extra);
    return new Request(`http://localhost${path}`, { headers: { authorization: `Bearer ${token}` } });
  }

  it('staff and forged role do not confer platform operator privileges', async () => {
    for (const claims of [{}, { role: 'admin', admin: true, superAdmin: true }]) {
      const req = await request(seed.userAId, claims);
      expect(await resultEntry(req)).toMatchObject({ status: 403, error: 'AUTH_FORBIDDEN' });
      await expect(sessionEntry(req)).rejects.toMatchObject({ status: 403 });
    }
  });

  it('missing and suspended operators are rejected by both entrances', async () => {
    for (const uid of [randomUUID(), operators.operatorSuspendedAuthUserId]) {
      const req = await request(uid);
      expect(await resultEntry(req)).toMatchObject({ status: 403, error: 'AUTH_FORBIDDEN' });
      await expect(sessionEntry(req)).rejects.toMatchObject({ status: 403 });
    }
  });

  it('AAL1 is never a business session, even with mfaPending=true', async () => {
    const req = await request(operators.operatorActiveAuthUserId, { aal: 'aal1' });
    expect(await resultEntry(req, { mfaPending: true })).toMatchObject({ status: 403, error: 'AUTH_MFA_REQUIRED' });
    await expect(sessionEntry(req, { mfaPending: true })).rejects.toMatchObject({ status: 403, code: 'MFA_REQUIRED' });
  });

  it('ACTIVE+AAL2 succeeds without a customer membership at both entrances', async () => {
    const req = await request(operators.operatorActiveAuthUserId);
    const result = await resultEntry(req);
    expect(result).toMatchObject({ status: 200, uid: operators.operatorActiveAuthUserId });
    expect(result.userData).toEqual({ uid: operators.operatorActiveAuthUserId, role: 'admin', operatorId: operators.operatorActiveId });
    const session = await sessionEntry(req);
    expect(session.operatorId).toBe(operators.operatorActiveId);
    expect(session.mfa?.outcome).toBe('ok');
    expect(JSON.stringify(session)).not.toMatch(/sessionToken|Bearer|email/);
  });

  it('me is an exact minimal identity response and does not elevate AAL1', async () => {
    const response = await me(await request(operators.operatorActiveAuthUserId, { aal: 'aal1' }, '/api/v2/operator/me'));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      authUserId: operators.operatorActiveAuthUserId,
      operatorId: operators.operatorActiveId,
      displayName: null,
      status: 'ACTIVE',
      aal: 'aal1',
      operatorMfaOk: false,
    });
    expect(response.headers.get('cache-control')).toContain('no-store');
  });

  it('MFA pending is limited to the exact allowlist and explicit option', async () => {
    for (const path of ['/api/admin/mfa-export', '/api/admin/mfa/status/other', '/api/admin/mfa/%73tatus']) {
      const req = await request(operators.operatorActiveAuthUserId, { aal: 'aal1' }, path);
      expect((await resultEntry(req, { mfaPending: true })).status).toBe(403);
    }
    const req = await request(operators.operatorActiveAuthUserId, { aal: 'aal1' }, '/api/admin/mfa/status');
    expect((await resultEntry(req)).status).toBe(403);
    expect((await resultEntry(req, { mfaPending: true })).status).toBe(200);
  });

  it('a signed sub belonging to another account cannot borrow operator identity', async () => {
    const req = await request(seed.userAId, { operatorId: operators.operatorActiveId });
    expect((await resultEntry(req)).status).toBe(403);
  });

  it('context never trusts only a company header and rejects AAL1', async () => {
    const path = '/api/v2/operator/context';
    const aal1 = await request(operators.operatorActiveAuthUserId, { aal: 'aal1' }, `${path}?companyId=${seed.companyAId}`);
    expect((await context(aal1)).status).toBe(403);
    const token = await createTestToken(operators.operatorActiveAuthUserId);
    const headerOnly = new Request(`http://localhost${path}`, {
      headers: { authorization: `Bearer ${token}`, 'x-company-id': seed.companyAId },
    });
    expect((await context(headerOnly)).status).toBe(400);
  });
});
