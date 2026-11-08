import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { decodeJwt } from 'jose';
import { openInvites, closeInvites, writeCounts, type InviteEnv } from './fixtures/pgr4_i_db';
import { createTestToken } from './fixtures/pgr3_0_fixture';
import { POST } from '../../src/app/api/v2/onboarding/company/route';
import { GET as me } from '../../src/app/api/v2/me/route';

describe('W4 first company bootstrap: real PG + HTTP', () => {
  let env: InviteEnv;
  beforeAll(async () => {
    env = await openInvites();
    vi.stubEnv('SUPABASE_URL', 'http://127.0.0.1:54321');
    vi.stubEnv('SUPABASE_ANON_KEY', 'fixture-public-key');
    // 공식 User 응답 fixture이다. 실제 Supabase 메일 확인/E2E 성공 증거가 아니다.
    vi.stubGlobal('fetch', vi.fn(async (_url, init) => {
      const claims = decodeJwt(new Headers(init?.headers).get('authorization')!.slice(7));
      return Response.json({ id: claims.sub, email: claims.email, email_confirmed_at: '2026-01-01T00:00:00Z' });
    }));
  });
  afterAll(async () => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); await closeInvites(env); });

  async function create(actor: string, key: string, body: unknown) {
    return POST(new Request('http://localhost/api/v2/onboarding/company', {
      method: 'POST', headers: { authorization: `Bearer ${await createTestToken(actor, { email: 'onboarding@example.test' })}`,
        'idempotency-key': key }, body: JSON.stringify(body),
    }));
  }
  const input = { company_name: 'W4 company', display_name: 'Owner', agree_terms: true, agree_privacy: true,
    agree_dpa: true, agree_marketing: false };

  it('동시 동일 키는 하나의 활성 소속·회사를 반환하고 /me에 반영한다', async () => {
    const actor = randomUUID();
    const key = randomUUID();
    const replies = await Promise.all([create(actor, key, input), create(actor, key, input)]);
    expect(replies.map(reply => reply.status)).toEqual([201, 201]);
    const [first, second] = await Promise.all(replies.map(reply => reply.json()));
    expect(first).toEqual(second);
    const response = await me(new Request('http://localhost/api/v2/me', {
      headers: { authorization: `Bearer ${await createTestToken(actor)}` },
    }));
    expect(response.status).toBe(200);
    const profile = await response.json();
    expect(profile.currentCompanyId).toBe(first.company_id);
    expect(profile.profile.member.id).toBe(first.member_id);
    expect(profile.profile.subscription).not.toBeNull();
    expect(profile.profile.seatAssigned).toBe(true);
    expect((await create(actor, key, { ...input, company_name: 'changed' })).status).toBe(409);
  });

  it('무인증·조작 역할·동의 누락은 DB 쓰기 전에 거부한다', async () => {
    const before = await writeCounts(env);
    expect((await POST(new Request('http://localhost/api/v2/onboarding/company', { method: 'POST', body: '{}' }))).status).toBe(401);
    expect((await create(randomUUID(), randomUUID(), { ...input, role: 'master' })).status).toBe(400);
    expect((await create(randomUUID(), randomUUID(), { ...input, agree_privacy: false })).status).toBe(400);
    expect(await writeCounts(env)).toEqual(before);
  });
});
