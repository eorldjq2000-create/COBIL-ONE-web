import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { adminConfig, cleanupTestDb, createTestToken, initTestDb, makeReq, type TestEnv } from './fixtures/pgr3_0_fixture';
import { setPool } from '../../src/server/db/pool';
import { POST as createInvite } from '../../src/app/api/v2/portal/invites/route';
import { POST as acceptInvite } from '../../src/app/api/v2/portal/invites/accept/route';

describe('PGR80: 포털 초대 수락 cobil_app 결함 검증', () => {
  let env: TestEnv;
  let adminClient: Client;
  let staffToken: string;

  const sendInvite = (body?: Record<string, unknown>, token = staffToken) =>
    createInvite(
      makeReq({
        method: 'POST',
        url: '/api/v2/portal/invites',
        token,
        companyId: env.seed.companyAId,
        body: { party_id: env.seed.partyId, expires_at: new Date(Date.now() + 86400000).toISOString(), ...body },
      })
    );

  beforeAll(async () => {
    env = await initTestDb('pgr80_accept');
    adminClient = new Client({ ...adminConfig, database: env.testDbName });
    await adminClient.connect();

    staffToken = await createTestToken(env.seed.userAId, { aal: 'aal2' });
    setPool({ host: '127.0.0.1', port: 5432, user: 'cobil_app', database: env.testDbName });
  });

  afterAll(async () => {
    if (adminClient) await adminClient.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('A1: cobil_app 에서 초대 수락이 200 이고 principal 이 생긴다', async () => {
    const inviteRes = await sendInvite();
    expect(inviteRes.status).toBe(201);
    const { invite_id, token } = await inviteRes.json();

    const customerAuthId = crypto.randomUUID();
    const customerToken = await createTestToken(customerAuthId);

    const acceptRes = await acceptInvite(
      makeReq({
        method: 'POST',
        url: '/api/v2/portal/invites/accept',
        token: customerToken,
        body: { token },
      })
    );
    expect(acceptRes.status).toBe(200);
    const body = await acceptRes.json();
    expect(body.principal_id).toBeDefined();
    expect(body.company_id).toBe(env.seed.companyAId);
    expect(body.party_id).toBe(env.seed.partyId);

    const inviteRow = (await adminClient.query('SELECT status FROM app.portal_invite WHERE id = $1', [invite_id])).rows[0];
    expect(inviteRow?.status).toBe('ACCEPTED');

    const principalRow = (
      await adminClient.query('SELECT status, auth_user_id FROM app.portal_principal WHERE id = $1', [body.principal_id])
    ).rows[0];
    expect(principalRow?.status).toBe('ACTIVE');
    expect(principalRow?.auth_user_id).toBe(customerAuthId);
  });

  it('A2: 같은 Idempotency-Key 재요청은 200 과 같은 principal_id', async () => {
    const inviteRes = await sendInvite();
    const { token } = await inviteRes.json();
    const customerToken = await createTestToken(crypto.randomUUID());
    const idemKey = `idem-${crypto.randomUUID()}`;

    const res1 = await acceptInvite(
      makeReq({
        method: 'POST',
        url: '/api/v2/portal/invites/accept',
        token: customerToken,
        body: { token },
        idemKey,
      })
    );
    expect(res1.status).toBe(200);
    const body1 = await res1.json();

    const res2 = await acceptInvite(
      makeReq({
        method: 'POST',
        url: '/api/v2/portal/invites/accept',
        token: customerToken,
        body: { token },
        idemKey,
      })
    );
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.principal_id).toBe(body1.principal_id);
  });

  it('A3: 다른 키로 재요청하면 400 INVITE_ALREADY_USED, company_id 노출 없음, 멱등 기록 0', async () => {
    const inviteRes = await sendInvite();
    const { token } = await inviteRes.json();
    const customerToken = await createTestToken(crypto.randomUUID());
    const key1 = `idem-${crypto.randomUUID()}`;
    const key2 = `idem-${crypto.randomUUID()}`;

    const res1 = await acceptInvite(
      makeReq({
        method: 'POST',
        url: '/api/v2/portal/invites/accept',
        token: customerToken,
        body: { token },
        idemKey: key1,
      })
    );
    expect(res1.status).toBe(200);

    const res2 = await acceptInvite(
      makeReq({
        method: 'POST',
        url: '/api/v2/portal/invites/accept',
        token: customerToken,
        body: { token },
        idemKey: key2,
      })
    );
    expect(res2.status).toBe(400);
    const body2 = await res2.json();
    expect(body2.error?.code).toBe('INVITE_ALREADY_USED');
    expect(JSON.stringify(body2)).not.toContain(env.seed.companyAId);

    const outboxRows = (
      await adminClient.query(
        `SELECT count(*)::int AS cnt FROM app.outbox_event WHERE topic = 'idempotency' AND dedupe_key = $1`,
        [key2]
      )
    ).rows;
    expect(Number(outboxRows[0]?.cnt)).toBe(0);
  });

  it('A4: 다른 사용자가 이미 수락된 초대로 요청하면 400 INVITE_ALREADY_USED', async () => {
    const inviteRes = await sendInvite();
    const { token } = await inviteRes.json();
    const tokenX = await createTestToken(crypto.randomUUID());
    const userYAuthId = crypto.randomUUID();
    const tokenY = await createTestToken(userYAuthId);

    const resX = await acceptInvite(
      makeReq({
        method: 'POST',
        url: '/api/v2/portal/invites/accept',
        token: tokenX,
        body: { token },
      })
    );
    expect(resX.status).toBe(200);

    const resY = await acceptInvite(
      makeReq({
        method: 'POST',
        url: '/api/v2/portal/invites/accept',
        token: tokenY,
        body: { token },
      })
    );
    expect(resY.status).toBe(400);
    const bodyY = await resY.json();
    expect(bodyY.error?.code).toBe('INVITE_ALREADY_USED');
    expect(JSON.stringify(bodyY)).not.toContain(env.seed.companyAId);

    const yPrincipals = (
      await adminClient.query(
        `SELECT count(*)::int AS cnt FROM app.portal_principal WHERE auth_user_id = $1`,
        [userYAuthId]
      )
    ).rows;
    expect(Number(yPrincipals[0]?.cnt)).toBe(0);
  });

  it('A5: 만료 초대는 400 INVITE_EXPIRED 이고 초대 상태가 EXPIRED 로 남는다', async () => {
    const expiredAt = new Date(Date.now() - 3600000).toISOString();
    const inviteRes = await sendInvite({ expires_at: expiredAt });
    const { invite_id, token } = await inviteRes.json();
    const customerToken = await createTestToken(crypto.randomUUID());

    const acceptRes = await acceptInvite(
      makeReq({
        method: 'POST',
        url: '/api/v2/portal/invites/accept',
        token: customerToken,
        body: { token },
      })
    );
    expect(acceptRes.status).toBe(400);
    const body = await acceptRes.json();
    expect(body.error?.code).toBe('INVITE_EXPIRED');

    const inviteRow = (await adminClient.query('SELECT status FROM app.portal_invite WHERE id = $1', [invite_id])).rows[0];
    expect(inviteRow?.status).toBe('EXPIRED');
  });

  it('A6: 없는 토큰은 400 INVALID_INVITE', async () => {
    const customerToken = await createTestToken(crypto.randomUUID());
    const acceptRes = await acceptInvite(
      makeReq({
        method: 'POST',
        url: '/api/v2/portal/invites/accept',
        token: customerToken,
        body: { token: 'x'.repeat(43) },
      })
    );
    expect(acceptRes.status).toBe(400);
    const body = await acceptRes.json();
    expect(body.error?.code).toBe('INVALID_INVITE');
  });

  it('A7: 함수 권한: PUBLIC 실행 불가, cobil_app 실행 가능', async () => {
    const privRes = await adminClient.query(
      `SELECT has_function_privilege('public', 'app.accept_portal_invite(bytea, uuid)', 'EXECUTE') AS p,
              has_function_privilege('cobil_app', 'app.accept_portal_invite(bytea, uuid)', 'EXECUTE') AS c`
    );
    expect(privRes.rows[0].p).toBe(false);
    expect(privRes.rows[0].c).toBe(true);
  });
});
