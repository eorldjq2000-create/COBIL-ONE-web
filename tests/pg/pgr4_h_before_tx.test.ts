import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { defineRoute } from '../../src/server/http/defineRoute';
import { setupTestEnvironment, teardownTestEnvironment, makeRequest, TestEnv } from './fixtures/pgr2b_helper';

describe('PGR4-H: 트랜잭션 전 훅', () => {
  let env: TestEnv;
  let root: string;
  const schema = z.object({ value: z.string().trim().min(1) });
  const request = (key: string, body: unknown = { value: ' ready ' }, token?: string) =>
    makeRequest('http://localhost/api/v2/me/hook', 'POST', token ?? env.tokenA, env.seed.companyAId, body, key);

  beforeAll(async () => {
    env = await setupTestEnvironment('pgr4h_hook');
    root = await mkdtemp(join(tmpdir(), 'pgr4h-hook-'));
  });
  afterAll(async () => {
    await teardownTestEnvironment(env);
    if (root) await rm(root, { recursive: true, force: true });
  });

  it('권한 검사 후 트랜잭션 밖에서 실행하고 입력·인증·params·결과를 전달한다', async () => {
    const beforeTx = vi.fn(async (ctx) => {
      expect(ctx.client).toBeUndefined();
      expect(ctx).toMatchObject({
        companyId: env.seed.companyAId, memberId: env.seed.memberAId,
        branchId: null, input: { value: 'ready' }, params: { id: 'resolved' },
        idempotencyKey: 'hook-context', authUser: { id: env.seed.userAId },
      });
      const active = await env.adminClient.query(
        `SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()
         AND usename = 'cobil_app' AND state = 'idle in transaction'`
      );
      expect(Number(active.rows[0].count)).toBe(0);
      return { prepared: ctx.input.value };
    });
    const route = defineRoute({
      method: 'POST', action: 'create', resourceType: 'import_job', schema, beforeTx,
      handler: async (ctx) => {
        const tx = await ctx.client.query('SELECT txid_current_if_assigned() AS id');
        expect(tx.rows[0].id).not.toBeNull();
        return { pre: ctx.pre };
      },
    });
    const response = await route(request('hook-context'), { params: Promise.resolve({ id: 'resolved' }) });
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ pre: { prepared: 'ready' } });
    expect(beforeTx).toHaveBeenCalledTimes(1);
  });

  it('권한 없는 멤버는 403이고 디스크 쓰기가 없다', async () => {
    const beforeTx = vi.fn(async () => writeFile(join(root, 'forbidden'), 'data'));
    const handler = vi.fn(async () => ({ ok: true }));
    const route = defineRoute({ method: 'POST', action: 'create', resourceType: 'import_job', beforeTx, handler });
    const response = await route(request('hook-forbidden', {}, env.tokenNoPerm));
    expect(response.status).toBe(403);
    expect(beforeTx).not.toHaveBeenCalled();
    expect(handler).not.toHaveBeenCalled();
    expect(await readdir(root)).toHaveLength(0);
  });

  it('인증·입력 검증 실패 및 대리접속 쓰기는 훅을 실행하지 않는다', async () => {
    const beforeTx = vi.fn(async () => 'unused');
    const route = defineRoute({
      method: 'POST', action: 'create', resourceType: 'import_job', schema, beforeTx,
      handler: async () => ({ ok: true }),
    });
    expect((await route(request('hook-auth', {}, 'invalid'))).status).toBe(401);
    expect((await route(request('hook-schema', { value: ' ' }))).status).toBe(400);
    const impersonated = request('hook-impersonated');
    impersonated.headers.set('x-impersonation-session', 'blocked');
    expect((await route(impersonated)).status).toBe(403);
    expect(beforeTx).not.toHaveBeenCalled();
  });

  it('저장된 멱등 응답 및 다른 본문 충돌은 훅을 재실행하지 않는다', async () => {
    const beforeTx = vi.fn(async () => ({ ready: true }));
    const handler = vi.fn(async () => ({ saved: 'response' }));
    const route = defineRoute({
      method: 'POST', action: 'create', resourceType: 'import_job', schema, beforeTx, handler,
    });
    const first = await route(request('hook-replay'));
    expect(first.status).toBe(201);
    expect((await route(request('hook-replay'))).status).toBe(201);
    expect(await (await route(request('hook-replay'))).json()).toEqual(await first.json());
    expect((await route(request('hook-replay', { value: 'changed' }))).status).toBe(409);
    expect(beforeTx).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('응답 본문 저장 금지는 재요청에서 ALREADY_PROCESSED이며 훅을 재실행하지 않는다', async () => {
    const beforeTx = vi.fn(async () => 'ready');
    const route = defineRoute({
      method: 'POST', beforeTx, idempotencyStoreBody: false,
      handler: async () => ({ secret: 'not-stored' }),
    });
    expect((await route(request('hook-no-body'))).status).toBe(201);
    const replay = await route(request('hook-no-body'));
    expect(replay.status).toBe(409);
    expect((await replay.json()).error.code).toBe('ALREADY_PROCESSED');
    expect(beforeTx).toHaveBeenCalledTimes(1);
  });

  it('같은 멱등 키의 동시 요청도 훅과 핸들러를 한 번만 실행한다', async () => {
    const beforeTx = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 40));
      return 'prepared';
    });
    const handler = vi.fn(async () => ({ saved: 'concurrent' }));
    const route = defineRoute({ method: 'POST', beforeTx, handler });
    const responses = await Promise.all(Array.from({ length: 4 }, () => route(request('hook-concurrent'))));
    expect(responses.map((res) => res.status)).toEqual([201, 201, 201, 201]);
    expect(await Promise.all(responses.map((res) => res.json()))).toEqual(
      Array.from({ length: 4 }, () => ({ saved: 'concurrent' }))
    );
    expect(beforeTx).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('훅 실패 시 핸들러·멱등 레코드 쓰기가 없고 같은 키로 재시도할 수 있다', async () => {
    const beforeTx = vi.fn().mockRejectedValueOnce(new Error('storage unavailable')).mockResolvedValue('ready');
    const handler = vi.fn(async () => ({ ok: true }));
    const route = defineRoute({ method: 'POST', beforeTx, handler });
    expect((await route(request('hook-retry'))).status).toBe(500);
    expect(handler).not.toHaveBeenCalled();
    const pending = await env.adminClient.query(
      `SELECT count(*) FROM app.outbox_event WHERE topic = 'idempotency' AND dedupe_key = 'hook-retry'`
    );
    expect(Number(pending.rows[0].count)).toBe(0);
    expect((await route(request('hook-retry'))).status).toBe(201);
    expect(beforeTx).toHaveBeenCalledTimes(2);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('권한 취소는 캐시 응답도 막고, 훅 이후 취소되면 본 트랜잭션에서 다시 거부한다', async () => {
    let revokeInHook = false;
    const cancelGrants = (cancel: boolean) => env.adminClient.query(
      `UPDATE app.permission_grant SET
         cancelled_at = CASE WHEN $3::boolean THEN clock_timestamp() ELSE NULL END,
         cancelled_by = CASE WHEN $3::boolean THEN $2::uuid ELSE NULL END,
         cancel_reason = CASE WHEN $3::boolean THEN 'beforeTx 권한 취소 시험' ELSE NULL END
       WHERE company_id = $1 AND member_id = $2`, [env.seed.companyAId, env.seed.memberAId, cancel]
    );
    const beforeTx = vi.fn(async () => {
      if (revokeInHook) await cancelGrants(true);
      return 'ready';
    });
    const handler = vi.fn(async () => ({ ok: true }));
    const route = defineRoute({ method: 'POST', action: 'create', resourceType: 'import_job', beforeTx, handler });
    try {
      expect((await route(request('hook-revoked-cache'))).status).toBe(201);
      await cancelGrants(true);
      expect((await route(request('hook-revoked-cache'))).status).toBe(403);
      expect(beforeTx).toHaveBeenCalledTimes(1);
      await cancelGrants(false);
      revokeInHook = true;
      expect((await route(request('hook-revoked-after-pre'))).status).toBe(403);
      expect(beforeTx).toHaveBeenCalledTimes(2);
      expect(handler).toHaveBeenCalledTimes(1);
    } finally {
      await cancelGrants(false);
    }
  });
});
