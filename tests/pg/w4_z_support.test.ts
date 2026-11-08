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
import {
  POST as createSupportRoute,
  GET as listSupportRoute,
} from '../../src/app/api/v2/operations/support/route';
import { getTicketComments } from '../../src/server/operations/w4/support';

describe('W4 Z-S: 고객지원(Helpdesk) 접수·격리 및 내부댓글 비노출 시험 (w4_z_support)', () => {
  let env: TestEnv;
  let client: Client;
  let tokenA: string;
  let tokenB: string;

  beforeAll(async () => {
    env = await initTestDb('w4_z_supp');
    tokenA = await createTestToken(env.seed.userAId, { aal: 'aal1' });
    tokenB = await createTestToken(env.seed.userBId, { aal: 'aal1' });

    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
  });

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('1. 지원 요청(티켓) 생성 및 고유 티켓번호 부여', async () => {
    const postReq = makeReq({
      method: 'POST',
      url: '/api/v2/operations/support',
      token: tokenA,
      companyId: env.seed.companyAId,
      body: {
        subject: '세금계산서 발행 오류 문의',
        priority: 'HIGH',
        content: '국세청 연동 시 오류 코드가 발생합니다.',
      },
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });

    const res = await createSupportRoute(postReq);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.ticket.id).toBeDefined();
    expect(body.ticket.ticket_no).toMatch(/^HD-\d{8}-[A-F0-9]+$/);
    expect(body.ticket.status).toBe('OPEN');
  });

  it('2. 회사간 데이터 격리: 회사 B는 회사 A의 지원 티켓을 볼 수 없음', async () => {
    // 회사 A 티켓 목록 조회 -> 조회됨
    const reqA = makeReq({
      method: 'GET',
      url: '/api/v2/operations/support',
      token: tokenA,
      companyId: env.seed.companyAId,
    });
    const resA = await listSupportRoute(reqA);
    expect(resA.status).toBe(200);
    const bodyA = await resA.json();
    expect(bodyA.tickets.length).toBeGreaterThan(0);

    // 회사 B 토큰으로 회사 B 조회 -> 비어 있음 (회사 A 티켓 누출 없음)
    const reqB = makeReq({
      method: 'GET',
      url: '/api/v2/operations/support',
      token: tokenB,
      companyId: env.seed.companyBId,
    });
    const resB = await listSupportRoute(reqB);
    expect(resB.status).toBe(200);
    const bodyB = await resB.json();
    expect(bodyB.tickets.length).toBe(0);

    // 회사 B 토큰으로 회사 A 헤더 접근 시도 -> 403 차단
    const crossReq = makeReq({
      method: 'GET',
      url: '/api/v2/operations/support',
      token: tokenB,
      companyId: env.seed.companyAId,
    });
    const crossRes = await listSupportRoute(crossReq);
    expect(crossRes.status).toBe(403);
  });

  it('3. 내부 댓글(is_internal=true) 고객 비노출 검증', async () => {
    // 티켓 1건 생성
    const ticketId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.helpdesk_ticket (
        id, company_id, ticket_no, requester_id, subject, priority, content, status
      ) VALUES ($1, $2, 'HD-TEST-COMMENT', $3, '댓글 테스트', 'LOW', '본문', 'OPEN')`,
      [ticketId, env.seed.companyAId, env.seed.userAId]
    );

    // 공개 댓글 및 내부 댓글 각각 1건 작성
    await client.query(
      `INSERT INTO app.helpdesk_comment (
        id, company_id, ticket_id, author_id, body, is_internal
      ) VALUES
      ($1, $3, $4, $5, '고객 안내용 답변입니다.', false),
      ($2, $3, $4, $5, '내부 개발팀 전용 메모: 버그 수정 중', true)`,
      [crypto.randomUUID(), crypto.randomUUID(), env.seed.companyAId, ticketId, env.seed.userAId]
    );

    // 일반 고객 조회 (isOperator = false)
    const customerComments = await getTicketComments(client, env.seed.companyAId, ticketId, false);
    expect(customerComments.length).toBe(1);
    expect(customerComments[0].body).toBe('고객 안내용 답변입니다.');
    expect(customerComments[0].is_internal).toBe(false);

    // 내부 운영자 조회 (isOperator = true)
    const operatorComments = await getTicketComments(client, env.seed.companyAId, ticketId, true);
    expect(operatorComments.length).toBe(2);
    expect(operatorComments.some((c) => c.is_internal === true)).toBe(true);
  });
});
