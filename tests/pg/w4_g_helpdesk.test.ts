import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { POST as helpdeskActRoute } from '../../src/app/api/v2/groupware/helpdesk/[id]/act/route';
import { POST as notiReadRoute } from '../../src/app/api/v2/groupware/notifications/[id]/read/route';
import { POST as resourcePostRoute } from '../../src/app/api/v2/r/[resource]/route';
import { initR8Db, cleanupR8Db, R8Env } from './fixtures/pgr3_8_seed';
import { createTestToken } from './fixtures/pgr3_0_fixture';
import { Client } from 'pg';
import { adminConfig } from './fixtures/pgr3_0_fixture';

describe('W4 G-S: 헬프데스크 티켓 수명주기·댓글 불변식 및 알림 읽음 보안 검증', () => {
  let env: R8Env;
  let tokenA: string;
  let tokenB: string;
  let coA: string;
  let coB: string;
  let ticketId: string;
  let closedTicketId: string;
  let notiAId: string;
  let notiBId: string;

  beforeAll(async () => {
    env = await initR8Db();
    coA = env.seed.companyAId;
    coB = env.seed.companyBId;
    tokenA = await createTestToken(env.seed.userAId);
    tokenB = await createTestToken(env.seed.userBId);

    ticketId = crypto.randomUUID();
    closedTicketId = crypto.randomUUID();
    notiAId = crypto.randomUUID();
    notiBId = crypto.randomUUID();

    const c = new Client({ ...adminConfig, database: env.testDbName });
    await c.connect();

    // 1. 헬프데스크 티켓 시드
    await c.query(
      `INSERT INTO app.helpdesk_ticket (id, company_id, ticket_no, requester_id, subject, priority, status)
       VALUES ($1, $2, 'HT-W4-01', $3, '로그인 장애 문의', 'HIGH', 'OPEN'),
              ($4, $2, 'HT-W4-CLOSED', $3, '마감된 문의', 'LOW', 'CLOSED')`,
      [ticketId, coA, env.seed.memberAId, closedTicketId]
    );

    // 2. 알림함 시드
    await c.query(
      `INSERT INTO app.notification_inbox (id, company_id, recipient_member_id, title, body, action_url, is_read)
       VALUES ($1, $2, $3, '결재 도착', '새로운 기안문이 도착했습니다', '/groupware/inbox', false),
              ($4, $5, $6, '타사 알림', '타사 알림입니다', '/groupware/inbox', false)`,
      [notiAId, coA, env.seed.memberAId, notiBId, coB, env.seed.memberBId]
    );

    await c.end();
  });

  afterAll(async () => {
    await cleanupR8Db(env?.testDbName);
  });

  function req(url: string, token: string, co: string, body: Record<string, unknown>) {
    return new Request(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
        'x-company-id': co,
        'idempotency-key': crypto.randomUUID(),
      },
      body: JSON.stringify(body),
    });
  }

  it('헬프데스크 배정(ASSIGN) -> 시작(START) -> 해결(RESOLVE) -> 마감(CLOSE) 정상 전이', async () => {
    const assignRes = await helpdeskActRoute(
      req(`http://localhost/api/v2/groupware/helpdesk/${ticketId}/act`, tokenA, coA, {
        action: 'ASSIGN',
        assignee_id: env.seed.memberAId,
      }),
      { params: Promise.resolve({ id: ticketId }) }
    );
    expect(assignRes.status).toBe(200);
    expect((await assignRes.json()).status).toBe('ASSIGNED');

    const startRes = await helpdeskActRoute(
      req(`http://localhost/api/v2/groupware/helpdesk/${ticketId}/act`, tokenA, coA, { action: 'START' }),
      { params: Promise.resolve({ id: ticketId }) }
    );
    expect(startRes.status).toBe(200);

    const resolveRes = await helpdeskActRoute(
      req(`http://localhost/api/v2/groupware/helpdesk/${ticketId}/act`, tokenA, coA, { action: 'RESOLVE' }),
      { params: Promise.resolve({ id: ticketId }) }
    );
    expect(resolveRes.status).toBe(200);

    const closeRes = await helpdeskActRoute(
      req(`http://localhost/api/v2/groupware/helpdesk/${ticketId}/act`, tokenA, coA, { action: 'CLOSE' }),
      { params: Promise.resolve({ id: ticketId }) }
    );
    expect(closeRes.status).toBe(200);
    expect((await closeRes.json()).status).toBe('CLOSED');
  });

  it('마감(CLOSED)된 티켓에 댓글 추가 또는 재배정 시도 시 409 차단', async () => {
    const commentFail = await helpdeskActRoute(
      req(`http://localhost/api/v2/groupware/helpdesk/${closedTicketId}/act`, tokenA, coA, {
        action: 'COMMENT',
        comment: '마감 후 추가 문의 시도',
      }),
      { params: Promise.resolve({ id: closedTicketId }) }
    );
    expect(commentFail.status).toBe(409);

    const reassignFail = await helpdeskActRoute(
      req(`http://localhost/api/v2/groupware/helpdesk/${closedTicketId}/act`, tokenA, coA, {
        action: 'REASSIGN',
        assignee_id: env.seed.memberAId,
      }),
      { params: Promise.resolve({ id: closedTicketId }) }
    );
    expect(reassignFail.status).toBe(409);
  });

  it('알림 읽음: 본인 성공, 타인 403/404, 허용 업무경로는 200', async () => {
    const readRes = await notiReadRoute(
      req(`http://localhost/api/v2/groupware/notifications/${notiAId}/read`, tokenA, coA, {
        action_url: '/groupware/projects',
      }),
      { params: Promise.resolve({ id: notiAId }) }
    );
    expect(readRes.status).toBe(200);

    const otherRead = await notiReadRoute(
      req(`http://localhost/api/v2/groupware/notifications/${notiAId}/read`, tokenB, coB, {}),
      { params: Promise.resolve({ id: notiAId }) }
    );
    expect([403, 404]).toContain(otherRead.status);
  });

  it('알림 action_url 허용목록: /\\host, 탭 낀 javascript:, 외부도메인은 400 거부', async () => {
    // 1. /\host 우회 경로 400 거부
    const slashHostRes = await notiReadRoute(
      req(`http://localhost/api/v2/groupware/notifications/${notiAId}/read`, tokenA, coA, {
        action_url: '/\\evil.com/path',
      }),
      { params: Promise.resolve({ id: notiAId }) }
    );
    expect(slashHostRes.status).toBe(400);

    // 2. 탭 낀 javascript: 거부
    const tabJsRes = await notiReadRoute(
      req(`http://localhost/api/v2/groupware/notifications/${notiAId}/read`, tokenA, coA, {
        action_url: 'java\tscript:alert(1)',
      }),
      { params: Promise.resolve({ id: notiAId }) }
    );
    expect(tabJsRes.status).toBe(400);

    // 3. 외부 도메인 링크 400 거부
    const extUrlRes = await notiReadRoute(
      req(`http://localhost/api/v2/groupware/notifications/${notiAId}/read`, tokenA, coA, {
        action_url: 'https://attacker.example.com/exploit',
      }),
      { params: Promise.resolve({ id: notiAId }) }
    );
    expect(extUrlRes.status).toBe(400);
  });

  it('should create helpdesk ticket, transition status, and append comment via v2', async () => {
    const newNo = `HT-${Date.now()}`;
    const ticketRes = await resourcePostRoute(
      req('http://localhost/api/v2/r/helpdesk-tickets', tokenA, coA, {
        ticket_no: newNo, requester_id: env.seed.memberAId,
        subject: 'V2 티켓 접수 테스트', priority: 'NORMAL', content: '내용', sla_due_at: null,
      }),
      { params: Promise.resolve({ resource: 'helpdesk-tickets' }) }
    );
    expect(ticketRes.status).toBe(201);
    const ticketJson = await ticketRes.json();
    const newId = ticketJson.id;
    const commentRes = await resourcePostRoute(
      req('http://localhost/api/v2/r/helpdesk-comments', tokenA, coA, {
        ticket_id: newId, author_id: env.seed.memberAId, body: '댓글 테스트', is_internal: false,
      }),
      { params: Promise.resolve({ resource: 'helpdesk-comments' }) }
    );
    expect(commentRes.status).toBe(201);
    const actRes = await helpdeskActRoute(
      req(`http://localhost/api/v2/groupware/helpdesk/${newId}/act`, tokenA, coA, {
        action: 'ASSIGN', assignee_id: env.seed.memberAId,
      }),
      { params: Promise.resolve({ id: newId }) }
    );
    expect(actRes.status).toBe(200);
    const actBody = await actRes.json();
    expect(actBody.status).toBe('ASSIGNED');
  });
});
