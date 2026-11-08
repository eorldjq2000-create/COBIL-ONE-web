import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { adminConfig, cleanupTestDb, createTestToken, initTestDb, makeReq, type TestEnv } from './fixtures/pgr3_0_fixture';
import { setPool } from '../../src/server/db/pool';
import { POST as createInvite } from '../../src/app/api/v2/portal/invites/route';
import { POST as acceptInvite } from '../../src/app/api/v2/portal/invites/accept/route';
import { POST as revokeInvite } from '../../src/app/api/v2/portal/invites/[id]/revoke/route';

describe('W4 U-S: 포털 초대·수락·폐기 무결성 검증 (w4_u_invites)', () => {
  let env: TestEnv;
  let client: Client;
  let staffToken: string;
  let staffTokenAal1: string;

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
    env = await initTestDb('w4_u_invites');
    setPool({ database: env.testDbName, user: 'postgres' });
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    staffToken = await createTestToken(env.seed.userAId, { aal: 'aal2' });
    staffTokenAal1 = await createTestToken(env.seed.userAId, { aal: 'aal1' });
  });

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('1. 직원(AAL2)이 유효한 초대 생성 시 201과 단회용 토큰이 발급되고 DB에는 해시만 저장된다', async () => {
    const res = await sendInvite();
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.invite_id && body.token).toBeTruthy();

    const dbRow = (await client.query('SELECT * FROM app.portal_invite WHERE id = $1', [body.invite_id])).rows[0];
    expect(dbRow.status).toBe('PENDING');
    expect(dbRow.token_hash).toBeDefined();
    expect(dbRow.token_hash.toString('hex')).not.toBe(body.token);
  });

  it('2. AAL1 토큰으로 초대 생성 요청 시 MFA_REQUIRED (403) 거부되어야 한다', async () => {
    const res = await sendInvite(undefined, staffTokenAal1);
    expect(res.status).toBe(403);
  });

  it('3. 고객이 발급된 토큰으로 초대를 수락하면 principal이 생성되고 상태가 ACCEPTED로 전이된다', async () => {
    const { token } = await (await sendInvite()).json();
    const customerAuthId = crypto.randomUUID();
    const customerToken = await createTestToken(customerAuthId);

    const acceptRes = await acceptInvite(
      makeReq({ method: 'POST', url: '/api/v2/portal/invites/accept', token: customerToken, body: { token } })
    );
    expect(acceptRes.status).toBe(200);
    const acceptBody = await acceptRes.json();
    expect(acceptBody.principal_id).toBeDefined();

    const principal = (await client.query('SELECT * FROM app.portal_principal WHERE id = $1', [acceptBody.principal_id])).rows[0];
    expect(principal.status).toBe('ACTIVE');
    expect(principal.auth_user_id).toBe(customerAuthId);
  });

  it('4. 이미 사용된 초대 토큰을 재사용하면 400 INVITE_ALREADY_USED 거부되어야 한다', async () => {
    const { token } = await (await sendInvite()).json();
    const customerToken = await createTestToken(crypto.randomUUID());

    const firstAccept = await acceptInvite(
      makeReq({ method: 'POST', url: '/api/v2/portal/invites/accept', token: customerToken, body: { token } })
    );
    expect(firstAccept.status).toBe(200);

    const secondAccept = await acceptInvite(
      makeReq({ method: 'POST', url: '/api/v2/portal/invites/accept', token: customerToken, body: { token } })
    );
    expect(secondAccept.status).toBe(400);
    const secondBody = await secondAccept.json();
    expect(secondBody.error.code).toBe('INVITE_ALREADY_USED');
    expect(secondBody.id).toBeUndefined();
    expect(secondBody.company_id).toBeUndefined();
    expect(JSON.stringify(secondBody)).not.toContain(env.seed.companyAId);
    expect(JSON.stringify(secondBody)).not.toContain('stack');
  });

  it('5. 만료된 초대 토큰 수락 시 400 INVITE_EXPIRED 거부되어야 한다', async () => {
    const expiredAt = new Date(Date.now() - 3600000).toISOString();
    const { token } = await (await sendInvite({ expires_at: expiredAt })).json();
    const customerToken = await createTestToken(crypto.randomUUID());

    const acceptRes = await acceptInvite(
      makeReq({ method: 'POST', url: '/api/v2/portal/invites/accept', token: customerToken, body: { token } })
    );
    expect(acceptRes.status).toBe(400);
    const body = await acceptRes.json();
    expect(body.error.code).toBe('INVITE_EXPIRED');
    expect(body.id).toBeUndefined();
    expect(body.company_id).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain(env.seed.companyAId);
    expect(JSON.stringify(body)).not.toContain('stack');
  });

  it('6. 직원이 철회(REVOKE)한 초대는 고객이 수락할 수 없어야 한다', async () => {
    const { invite_id, token } = await (await sendInvite()).json();

    const revokeRes = await revokeInvite(
      makeReq({
        method: 'POST',
        url: `/api/v2/portal/invites/${invite_id}/revoke`,
        token: staffToken,
        companyId: env.seed.companyAId,
      }),
      { params: Promise.resolve({ id: invite_id }) }
    );
    expect(revokeRes.status).toBe(201);

    const customerToken = await createTestToken(crypto.randomUUID());
    const acceptRes = await acceptInvite(
      makeReq({ method: 'POST', url: '/api/v2/portal/invites/accept', token: customerToken, body: { token } })
    );
    expect(acceptRes.status).toBe(400);
    const body = await acceptRes.json();
    expect(body.error.code).toBe('INVITE_ALREADY_USED');
    expect(body.id).toBeUndefined();
    expect(body.company_id).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain(env.seed.companyAId);
  });

  it('7. 잘못되었거나 다른 회사/미존재 초대 토큰은 400 INVALID_INVITE 거부되고 내부 ID·오류 원문이 노출되지 않아야 한다', async () => {
    const customerToken = await createTestToken(crypto.randomUUID());
    const acceptRes = await acceptInvite(
      makeReq({ method: 'POST', url: '/api/v2/portal/invites/accept', token: customerToken, body: { token: '00001111222233334444555566667777' } })
    );
    expect(acceptRes.status).toBe(400);
    const body = await acceptRes.json();
    expect(body.error.code).toBe('INVALID_INVITE');
    expect(body.id).toBeUndefined();
    expect(body.company_id).toBeUndefined();
    expect(body.party_id).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain(env.seed.companyAId);
    expect(JSON.stringify(body)).not.toContain('stack');
    expect(JSON.stringify(body)).not.toContain('Postgres');
  });

  it('8. 동일 토큰 동시 수락 시 경쟁 조건 방어(FOR UPDATE)로 1건만 성공해야 한다', async () => {
    const { token } = await (await sendInvite()).json();

    const user1Token = await createTestToken(crypto.randomUUID());
    const user2Token = await createTestToken(crypto.randomUUID());

    const [res1, res2] = await Promise.all([
      acceptInvite(makeReq({ method: 'POST', url: '/api/v2/portal/invites/accept', token: user1Token, body: { token } })),
      acceptInvite(makeReq({ method: 'POST', url: '/api/v2/portal/invites/accept', token: user2Token, body: { token } })),
    ]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([200, 400]);
  });
});
