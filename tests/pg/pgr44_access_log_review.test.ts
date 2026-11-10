import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import {
  initTestDb,
  cleanupTestDb,
  createTestToken,
  makeReq,
  TestEnv,
  adminConfig,
} from './fixtures/pgr3_0_fixture';
import { GET as getAccessLogsRoute } from '../../src/app/api/v2/operations/access-logs/route';
import { POST as postAccessLogReviewsRoute } from '../../src/app/api/v2/operations/access-log-reviews/route';

describe('PGR44-ZU1F: 접속기록 정기 점검 v2 연결 및 이상징후 검증 (pgr44_access_log_review)', () => {
  let env: TestEnv;
  let client: Client;
  let tokenAal2: string;
  const actorX = crypto.randomUUID();
  const actorY = crypto.randomUUID();

  beforeAll(async () => {
    env = await initTestDb('pgr44zu1f');
    tokenAal2 = await createTestToken(env.seed.userAId, { aal: 'aal2' });

    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    // 기존 시드의 와일드카드 권한을 정리하고, 계획서대로 회사 A 멤버 A 에게 ('read','access_log') 와 ('manage','access_log') 두 행 부여
    await client.query(
      `UPDATE app.permission_grant
       SET cancelled_at = clock_timestamp(),
           cancelled_by = $2,
           cancel_reason = 'pgr44 권한 격리'
       WHERE company_id = $1 AND member_id = $2 AND action = '*' AND resource_type = '*'`,
      [env.seed.companyAId, env.seed.memberAId]
    );

    await client.query(
      `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
       VALUES
         ($1, $2, $3, 'read', 'access_log', 'COMPANY', clock_timestamp() - interval '1 hour'),
         ($4, $2, $3, 'manage', 'access_log', 'COMPANY', clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), env.seed.companyAId, env.seed.memberAId, crypto.randomUUID()]
    );

    // app.access_log 회사 A 행
    // 행위자 X: 2026-11-03T10:00:00+09:00 1건, 2026-11-03T23:30:00+09:00 1건
    await client.query(
      `INSERT INTO app.access_log (id, company_id, actor_id, access_type, resource_type, request_id, occurred_at)
       VALUES
         (app.uuidv7(), $1, $2, 'READ', 'party_contact', 'req-x1', '2026-11-03T10:00:00+09:00'::timestamptz),
         (app.uuidv7(), $1, $2, 'READ', 'party_contact', 'req-x2', '2026-11-03T23:30:00+09:00'::timestamptz)`,
      [env.seed.companyAId, actorX]
    );

    // 행위자 Y: 2026-11-04T10:00:00+09:00 에 generate_series(1,501) 로 501건
    await client.query(
      `INSERT INTO app.access_log (id, company_id, actor_id, access_type, resource_type, request_id, occurred_at)
       SELECT app.uuidv7(), $1, $2, 'READ', 'party_contact', 'req-y-' || s, '2026-11-04T10:00:00+09:00'::timestamptz
       FROM generate_series(1, 501) s`,
      [env.seed.companyAId, actorY]
    );

    // app.access_log 회사 B 행: 행위자 X, 2026-11-03T11:00:00+09:00 1건
    await client.query(
      `INSERT INTO app.access_log (id, company_id, actor_id, access_type, resource_type, request_id, occurred_at)
       VALUES (app.uuidv7(), $1, $2, 'READ', 'party_contact', 'req-xb', '2026-11-03T11:00:00+09:00'::timestamptz)`,
      [env.seed.companyBId, actorX]
    );

    // app.audit_event 회사 A 행: actor_id X, action 'EXPORT_DOWNLOAD', resource_type 'company_export_job', occurred_at 2026-11-05T12:00:00+09:00
    await client.query(
      `INSERT INTO app.audit_event (id, company_id, actor_id, action, resource_type, request_id, occurred_at)
       VALUES (app.uuidv7(), $1, $2, 'EXPORT_DOWNLOAD', 'company_export_job', 'req-exp-1', '2026-11-05T12:00:00+09:00'::timestamptz)`,
      [env.seed.companyAId, actorX]
    );
  });

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('날짜 범위 조회는 KST 일자별 건수와 상태를 days 로 돌려준다', async () => {
    const req = makeReq({
      method: 'GET',
      url: '/api/v2/operations/access-logs?from=2026-11-02&to=2026-11-08',
      token: tokenAal2,
      companyId: env.seed.companyAId,
    });
    const res = await getAccessLogsRoute(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.days).toHaveLength(7);
    expect(body.days[0]).toEqual({ date: '2026-11-02', count: 0, status: 'NO_RECORDS' });
    expect(body.days[1]).toEqual({ date: '2026-11-03', count: 2, status: 'OK' });
    expect(body.days[2]).toEqual({ date: '2026-11-04', count: 501, status: 'OK' });
    expect(body.days[6]).toEqual({ date: '2026-11-08', count: 0, status: 'EMPTY' });
  });

  it('이상징후는 OFF_HOURS·HEAVY_ACCESS·DOWNLOAD 를 행위자·일자별로 돌려준다', async () => {
    const req = makeReq({
      method: 'GET',
      url: '/api/v2/operations/access-logs?from=2026-11-02&to=2026-11-08',
      token: tokenAal2,
      companyId: env.seed.companyAId,
    });
    const res = await getAccessLogsRoute(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    const sorted = [...body.anomalies].sort((a: any, b: any) => {
      if (a.type !== b.type) return a.type.localeCompare(b.type);
      if (a.date !== b.date) return a.date.localeCompare(b.date);
      return (a.uid || '').localeCompare(b.uid || '');
    });
    expect(sorted).toEqual([
      { type: 'DOWNLOAD', date: '2026-11-05', uid: actorX, count: 1 },
      { type: 'HEAVY_ACCESS', date: '2026-11-04', uid: actorY, count: 501 },
      { type: 'OFF_HOURS', date: '2026-11-03', uid: actorX, count: 1 },
    ]);
    expect(sorted.some((a: any) => a.type === 'HEAVY_ACCESS' && a.uid === actorX)).toBe(false);
  });

  it('날짜만 준 to 는 그날 끝까지 포함한다', async () => {
    const req = makeReq({
      method: 'GET',
      url: '/api/v2/operations/access-logs?from=2026-11-03&to=2026-11-03',
      token: tokenAal2,
      companyId: env.seed.companyAId,
    });
    const res = await getAccessLogsRoute(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.access_logs).toHaveLength(2);
    const targetTime = new Date('2026-11-03T23:30:00+09:00').getTime();
    expect(body.access_logs.some((l: any) => new Date(l.occurred_at).getTime() === targetTime)).toBe(true);
  });

  it('범위가 거꾸로이거나 92일을 넘으면 400 INVALID_RANGE', async () => {
    const req1 = makeReq({
      method: 'GET',
      url: '/api/v2/operations/access-logs?from=2026-11-08&to=2026-11-02',
      token: tokenAal2,
      companyId: env.seed.companyAId,
    });
    const res1 = await getAccessLogsRoute(req1);
    expect(res1.status).toBe(400);
    const body1 = await res1.json();
    expect(body1.error.code).toBe('INVALID_RANGE');

    const req2 = makeReq({
      method: 'GET',
      url: '/api/v2/operations/access-logs?from=2026-01-01&to=2026-11-02',
      token: tokenAal2,
      companyId: env.seed.companyAId,
    });
    const res2 = await getAccessLogsRoute(req2);
    expect(res2.status).toBe(400);
    const body2 = await res2.json();
    expect(body2.error.code).toBe('INVALID_RANGE');
  });

  it('from·to 가 없으면 days·anomalies 는 빈 배열이고 목록은 그대로', async () => {
    const req = makeReq({
      method: 'GET',
      url: '/api/v2/operations/access-logs',
      token: tokenAal2,
      companyId: env.seed.companyAId,
    });
    const res = await getAccessLogsRoute(req);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.days).toEqual([]);
    expect(body.anomalies).toEqual([]);
    expect(Array.isArray(body.access_logs)).toBe(true);
  });

  it('점검 결과 POST 는 access_log_review 1행을 만든다', async () => {
    const countBefore = (await client.query('SELECT count(*)::int AS cnt FROM app.access_log_review')).rows[0].cnt;
    const req = makeReq({
      method: 'POST',
      url: '/api/v2/operations/access-log-reviews',
      token: tokenAal2,
      companyId: env.seed.companyAId,
      idemKey: crypto.randomUUID(),
      body: {
        period: { from: '2026-11-02', to: '2026-11-08' },
        result: 'ISSUE_FOUND',
        note: '야간 조회 확인',
        findings: [{ type: 'OFF_HOURS', date: '2026-11-03', uid: actorX, count: 1 }],
      },
    });
    const res = await postAccessLogReviewsRoute(req);
    expect(res.status).toBe(201);
    const check = await client.query(
      'SELECT company_id, period_from::text, period_to::text, result, note, findings, reviewed_by FROM app.access_log_review'
    );
    expect(check.rows.length - countBefore).toBe(1);
    const row = check.rows[check.rows.length - 1];
    expect(row.company_id).toBe(env.seed.companyAId);
    expect(row.period_from).toBe('2026-11-02');
    expect(row.period_to).toBe('2026-11-08');
    expect(row.result).toBe('ISSUE_FOUND');
    expect(row.note).toBe('야간 조회 확인');
    expect(row.findings).toHaveLength(1);
    expect(row.reviewed_by).not.toBeNull();
  });

  it('같은 Idempotency-Key 재시도는 행을 하나만 만든다', async () => {
    const idemKey = crypto.randomUUID();
    const bodyPayload = {
      period: { from: '2026-11-02', to: '2026-11-08' },
      result: 'OK' as const,
      note: '',
      findings: [],
    };
    const countBefore = (await client.query('SELECT count(*)::int AS cnt FROM app.access_log_review')).rows[0].cnt;
    const req1 = makeReq({
      method: 'POST',
      url: '/api/v2/operations/access-log-reviews',
      token: tokenAal2,
      companyId: env.seed.companyAId,
      idemKey,
      body: bodyPayload,
    });
    const res1 = await postAccessLogReviewsRoute(req1);
    expect(res1.status).toBe(201);

    const req2 = makeReq({
      method: 'POST',
      url: '/api/v2/operations/access-log-reviews',
      token: tokenAal2,
      companyId: env.seed.companyAId,
      idemKey,
      body: bodyPayload,
    });
    const res2 = await postAccessLogReviewsRoute(req2);
    expect(res2.status).toBe(201);

    const countAfter = (await client.query('SELECT count(*)::int AS cnt FROM app.access_log_review')).rows[0].cnt;
    expect(countAfter - countBefore).toBe(1);
  });

  it('ISSUE_FOUND 인데 note 가 비면 400 이고 행이 생기지 않는다', async () => {
    const countBefore = (await client.query('SELECT count(*)::int AS cnt FROM app.access_log_review')).rows[0].cnt;
    const req = makeReq({
      method: 'POST',
      url: '/api/v2/operations/access-log-reviews',
      token: tokenAal2,
      companyId: env.seed.companyAId,
      idemKey: crypto.randomUUID(),
      body: {
        period: { from: '2026-11-02', to: '2026-11-08' },
        result: 'ISSUE_FOUND',
        note: '  ',
        findings: [],
      },
    });
    const res = await postAccessLogReviewsRoute(req);
    expect(res.status).toBe(400);
    const countAfter = (await client.query('SELECT count(*)::int AS cnt FROM app.access_log_review')).rows[0].cnt;
    expect(countAfter - countBefore).toBe(0);
  });

  it('본문에 모르는 필드가 있으면 400 이고 행이 생기지 않는다', async () => {
    const countBefore = (await client.query('SELECT count(*)::int AS cnt FROM app.access_log_review')).rows[0].cnt;
    const req = makeReq({
      method: 'POST',
      url: '/api/v2/operations/access-log-reviews',
      token: tokenAal2,
      companyId: env.seed.companyAId,
      idemKey: crypto.randomUUID(),
      body: {
        period: { from: '2026-11-02', to: '2026-11-08' },
        result: 'OK',
        note: '',
        findings: [],
        reviewed_by: crypto.randomUUID(),
      },
    });
    const res = await postAccessLogReviewsRoute(req);
    expect(res.status).toBe(400);
    const countAfter = (await client.query('SELECT count(*)::int AS cnt FROM app.access_log_review')).rows[0].cnt;
    expect(countAfter - countBefore).toBe(0);
  });

  it('앱 롤은 access_log_review 를 고치거나 지울 수 없다', async () => {
    const appClient = new Client({ host: '127.0.0.1', port: 5432, user: 'cobil_app', database: env.testDbName });
    await appClient.connect();
    await appClient.query('SELECT app.begin_request($1, $2, null)', [env.seed.userAId, env.seed.companyAId]);

    let updateErr: any;
    try {
      await appClient.query("UPDATE app.access_log_review SET note = 'changed' WHERE company_id = $1", [env.seed.companyAId]);
    } catch (e) {
      updateErr = e;
    }
    expect(updateErr?.code).toBe('42501');

    let deleteErr: any;
    try {
      await appClient.query("DELETE FROM app.access_log_review WHERE company_id = $1", [env.seed.companyAId]);
    } catch (e) {
      deleteErr = e;
    }
    expect(deleteErr?.code).toBe('42501');
    await appClient.end();
  });

  it('manage 권한이 없으면 403 이고 행이 생기지 않는다', async () => {
    await client.query(
      `UPDATE app.permission_grant
       SET cancelled_at = clock_timestamp(),
           cancelled_by = $3,
           cancel_reason = '권한 취소'
       WHERE company_id = $1 AND member_id = $2 AND action = 'manage' AND resource_type = 'access_log'`,
      [env.seed.companyAId, env.seed.memberAId, env.seed.userAId]
    );
    const countBefore = (await client.query('SELECT count(*)::int AS cnt FROM app.access_log_review')).rows[0].cnt;
    const req = makeReq({
      method: 'POST',
      url: '/api/v2/operations/access-log-reviews',
      token: tokenAal2,
      companyId: env.seed.companyAId,
      idemKey: crypto.randomUUID(),
      body: {
        period: { from: '2026-11-02', to: '2026-11-08' },
        result: 'OK',
        note: '',
        findings: [],
      },
    });
    const res = await postAccessLogReviewsRoute(req);
    expect(res.status).toBe(403);
    const countAfter = (await client.query('SELECT count(*)::int AS cnt FROM app.access_log_review')).rows[0].cnt;
    expect(countAfter - countBefore).toBe(0);
  });
});
