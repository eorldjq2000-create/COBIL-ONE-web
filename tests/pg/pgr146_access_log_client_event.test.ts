import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { initTestDb, cleanupTestDb, createTestToken, makeReq, adminConfig, TestEnv } from './fixtures/pgr3_0_fixture';
import { POST as recordClientEvent } from '../../src/app/api/v2/operations/access-logs/client-events/route';

// PGR146: 클라이언트 화면 조회·엑셀 다운로드 접속기록을 PG app.access_log 에 남긴다.
describe('PGR146 클라이언트 접근 기록 v2', () => {
  let env: TestEnv;
  let token: string;
  let db: Client;
  const post = (body: unknown, opts: { token?: string; companyId?: string } = {}) =>
    recordClientEvent(
      makeReq({
        method: 'POST', url: '/api/v2/operations/access-logs/client-events',
        token: opts.token ?? token, companyId: opts.companyId ?? env.seed.companyAId, body,
      })
    );
  const rows = async () =>
    (await db.query(
      `SELECT access_type, resource_type, screen, subject_ids, item_count, search_query, actor_id
       FROM app.access_log WHERE company_id = $1 AND resource_type = 'client_screen' ORDER BY occurred_at`,
      [env.seed.companyAId]
    )).rows;

  beforeAll(async () => {
    env = await initTestDb('pgr146_acl');
    token = await createTestToken(env.seed.userAId);
    db = new Client({ ...adminConfig, database: env.testDbName });
    await db.connect();
  }, 120_000);
  afterAll(async () => {
    await db?.end().catch(() => {});
    await cleanupTestDb(env?.testDbName);
  });

  it('1. DOWNLOAD 기록은 201 이고 화면·대상자·건수·검색어가 한 행으로 남는다', async () => {
    const res = await post({ kind: 'DOWNLOAD', screen: 'dl.staff', ids: ['a1', 'b2'], count: 2, q: '홍길동' });
    expect(res.status).toBe(201);
    const r = await rows();
    expect(r).toHaveLength(1);
    expect(r[0].access_type).toBe('DOWNLOAD');
    expect(r[0].screen).toBe('dl.staff');
    expect(r[0].subject_ids).toEqual(['a1', 'b2']);
    expect(Number(r[0].item_count)).toBe(2);
    expect(r[0].search_query).toBe('홍길동');
    expect(r[0].actor_id).not.toBeNull();
  });

  it('2. VIEW 기록은 access_type READ 로 남는다', async () => {
    const res = await post({ kind: 'VIEW', screen: 'hr.staff', ids: [] });
    expect(res.status).toBe(201);
    const r = await rows();
    expect(r).toHaveLength(2);
    expect(r[1].access_type).toBe('READ');
    expect(r[1].screen).toBe('hr.staff');
    expect(r[1].subject_ids).toEqual([]);
  });

  it('3. 목록 밖 screen·kind 와 맞지 않는 screen·ids 51개·음수 count 는 400 이고 행이 늘지 않는다', async () => {
    const before = (await rows()).length;
    for (const body of [
      { kind: 'DOWNLOAD', screen: 'not.a.screen' },
      { kind: 'VIEW', screen: 'dl.staff' },
      { kind: 'DOWNLOAD', screen: 'dl.staff', ids: Array.from({ length: 51 }, (_, i) => `x${i}`) },
      { kind: 'DOWNLOAD', screen: 'dl.staff', count: -1 },
    ]) {
      const res = await post(body);
      expect(res.status).toBe(400);
    }
    expect((await rows()).length).toBe(before);
  });

  it('4. 토큰이 없으면 401 이고 행이 늘지 않는다', async () => {
    const before = (await rows()).length;
    const res = await recordClientEvent(
      makeReq({ method: 'POST', url: '/api/v2/operations/access-logs/client-events', companyId: env.seed.companyAId, body: { kind: 'VIEW', screen: 'hr.staff' } })
    );
    expect(res.status).toBe(401);
    expect((await rows()).length).toBe(before);
  });

  it('5. 접근 로그는 고치거나 지울 수 없다(append-only 유지)', async () => {
    await expect(db.query(`UPDATE app.access_log SET screen = 'x' WHERE resource_type = 'client_screen'`)).rejects.toThrow();
  });
});
