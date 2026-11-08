import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { POST as helpdeskActRoute } from '../../src/app/api/v2/groupware/helpdesk/[id]/act/route';
import { POST as notiReadRoute } from '../../src/app/api/v2/groupware/notifications/[id]/read/route';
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

    // 2. 알림함 시드 (회사 A memberA용 및 회사 B memberB용)
    await c.query(
      `INSERT INTO app.notification_inbox (id, company_id, recipient_member_id, title, body, action_url, is_read)
       VALUES ($1, $2, $3, '결재 도착', '새로운 기안문이 도착했습니다', '/approval/inbox', false),
              ($4, $5, $6, '타사 알림', '타사 알림입니다', '/company-b/inbox', false)`,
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
    // 1. 배정
    const assignRes = await helpdeskActRoute(
      req(`http://localhost/api/v2/groupware/helpdesk/${ticketId}/act`, tokenA, coA, {
        action: 'ASSIGN',
        assignee_id: env.seed.memberAId,
      }),
      { params: Promise.resolve({ id: ticketId }) }
    );
    expect(assignRes.status).toBe(200);
    expect((await assignRes.json()).status).toBe('ASSIGNED');

    // 2. 시작
    const startRes = await helpdeskActRoute(
      req(`http://localhost/api/v2/groupware/helpdesk/${ticketId}/act`, tokenA, coA, { action: 'START' }),
      { params: Promise.resolve({ id: ticketId }) }
    );
    expect(startRes.status).toBe(200);
    expect((await startRes.json()).status).toBe('IN_PROGRESS');

    // 3. 해결
    const resolveRes = await helpdeskActRoute(
      req(`http://localhost/api/v2/groupware/helpdesk/${ticketId}/act`, tokenA, coA, { action: 'RESOLVE' }),
      { params: Promise.resolve({ id: ticketId }) }
    );
    expect(resolveRes.status).toBe(200);

    // 4. 마감
    const closeRes = await helpdeskActRoute(
      req(`http://localhost/api/v2/groupware/helpdesk/${ticketId}/act`, tokenA, coA, { action: 'CLOSE' }),
      { params: Promise.resolve({ id: ticketId }) }
    );
    expect(closeRes.status).toBe(200);
    expect((await closeRes.json()).status).toBe('CLOSED');
  });

  it('마감(CLOSED)된 티켓에 댓글 추가 또는 재배정 시도 시 409 차단', async () => {
    // 마감 티켓 댓글 등록 시도
    const commentFail = await helpdeskActRoute(
      req(`http://localhost/api/v2/groupware/helpdesk/${closedTicketId}/act`, tokenA, coA, {
        action: 'COMMENT',
        comment: '마감 후 추가 문의 시도',
      }),
      { params: Promise.resolve({ id: closedTicketId }) }
    );
    expect(commentFail.status).toBe(409);

    // 마감 티켓 재배정 시도
    const reassignFail = await helpdeskActRoute(
      req(`http://localhost/api/v2/groupware/helpdesk/${closedTicketId}/act`, tokenA, coA, {
        action: 'REASSIGN',
        assignee_id: env.seed.memberAId,
      }),
      { params: Promise.resolve({ id: closedTicketId }) }
    );
    expect(reassignFail.status).toBe(409);
  });

  it('알림 읽음 처리 성공 및 타인 알림 읽음 시도 시 403 차단', async () => {
    // 1. 본인 알림 읽음 처리 성공
    const readRes = await notiReadRoute(
      req(`http://localhost/api/v2/groupware/notifications/${notiAId}/read`, tokenA, coA, {}),
      { params: Promise.resolve({ id: notiAId }) }
    );
    expect(readRes.status).toBe(200);
    expect((await readRes.json()).is_read).toBe(true);

    // 2. 다른 사용자(회사 B)가 알림 A를 읽으려 하거나 타사 알림 접근 시 403/404 차단
    const otherRead = await notiReadRoute(
      req(`http://localhost/api/v2/groupware/notifications/${notiAId}/read`, tokenB, coB, {}),
      { params: Promise.resolve({ id: notiAId }) }
    );
    expect([403, 404]).toContain(otherRead.status);
  });

  it('알림 action_url에 위험한 URL(javascript:) 삽입 시 400 거부', async () => {
    const dangerRes = await notiReadRoute(
      req(`http://localhost/api/v2/groupware/notifications/${notiAId}/read`, tokenA, coA, {
        action_url: 'javascript:alert(1)',
      }),
      { params: Promise.resolve({ id: notiAId }) }
    );
    expect(dangerRes.status).toBe(400);
  });
});
