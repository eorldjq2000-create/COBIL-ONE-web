import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { closeInvites, openInvites, writeCounts, type InviteEnv } from './fixtures/pgr4_i_db';
import { issuedInvite, requestRevoke } from './fixtures/pgr4_i_api';
import { createTestToken } from './fixtures/pgr3_0_fixture';
import { POST } from '../../src/app/api/v2/onboarding/join/route';

describe('W4 invite-only join: real PG + HTTP', () => {
  let env: InviteEnv;
  beforeAll(async () => { env = await openInvites(); });
  afterAll(async () => { await closeInvites(env); });
  async function join(body: unknown, email: string, user = randomUUID(), key = randomUUID()) {
    return POST(new Request('http://localhost/api/v2/onboarding/join', {
      method: 'POST', headers: { authorization: `Bearer ${await createTestToken(user, { email })}`,
        'idempotency-key': key }, body: JSON.stringify(body),
    }));
  }
  const consent = { agree_terms: true, agree_privacy: true, agree_marketing: false };

  it('유효 초대만 수락하고 같은 작업 키 재시도는 같은 결과를 반환한다', async () => {
    const invite = await issuedInvite(env);
    const actor = randomUUID();
    const key = randomUUID();
    const input = { ...consent, token: invite.token, display_name: 'Staff' };
    const first = await join(input, invite.email, actor, key);
    expect(first.status).toBe(201);
    const accepted = await first.json();
    expect(accepted).toMatchObject({ ok: true, company_id: env.seed.companyAId });
    const before = await writeCounts(env);
    const retry = await join(input, invite.email, actor, key);
    expect(retry.status).toBe(201);
    expect(await retry.json()).toEqual(accepted);
    expect(await writeCounts(env)).toEqual(before);
    expect((await join({ ...input, display_name: 'Changed' }, invite.email, actor, key)).status).toBe(409);
  });

  it('회사코드만·다른 코드·다른 이메일·만료·취소는 쓰기 0으로 거부한다', async () => {
    const invite = await issuedInvite(env);
    const input = { ...consent, token: invite.token, display_name: 'Staff' };
    let before = await writeCounts(env);
    expect((await join({ ...consent, display_name: 'Staff', company_code: 'ONLYCODE' }, invite.email)).status).toBe(400);
    expect((await join({ ...input, company_code: 'OTHER' }, invite.email)).status).toBe(400);
    expect((await join(input, 'different@example.test')).status).toBe(400);
    expect(await writeCounts(env)).toEqual(before);
    await env.admin.query("UPDATE app.member_invite SET expires_at=clock_timestamp()-interval '1 second' WHERE id=$1", [invite.invite_id]);
    before = await writeCounts(env);
    expect((await join(input, invite.email)).status).toBe(400);
    expect(await writeCounts(env)).toEqual(before);
    const revoked = await issuedInvite(env);
    expect((await requestRevoke(env, revoked.invite_id)).status).toBe(200);
    before = await writeCounts(env);
    expect((await join({ ...input, token: revoked.token }, revoked.email)).status).toBe(400);
    expect(await writeCounts(env)).toEqual(before);
  });

  it('다른 작업 키로 동시 수락해도 새 멤버와 활성 소속은 하나다', async () => {
    const invite = await issuedInvite(env);
    const actor = randomUUID();
    const input = { ...consent, token: invite.token, display_name: 'Staff' };
    const replies = await Promise.all([join(input, invite.email, actor), join(input, invite.email, actor)]);
    expect(replies.map(reply => reply.status).sort()).toEqual([201, 400]);
    const rows = await env.admin.query(`SELECT count(*)::int AS count FROM app.membership ms
      JOIN app.member m ON m.id=ms.member_id WHERE m.auth_user_id=$1 AND ms.cancelled_at IS NULL`, [actor]);
    expect(rows.rows[0].count).toBe(1);
  });
});
