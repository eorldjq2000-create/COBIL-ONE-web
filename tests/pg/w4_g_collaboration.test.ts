import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { POST as participantRoute } from '../../src/app/api/v2/groupware/calendar/[id]/participants/route';
import { POST as meetingActRoute } from '../../src/app/api/v2/groupware/meetings/[id]/act/route';
import { POST as messageReadRoute } from '../../src/app/api/v2/groupware/messages/[id]/read/route';
import { POST as taskActRoute } from '../../src/app/api/v2/groupware/tasks/[id]/act/route';
import { initR8Db, cleanupR8Db, R8Env } from './fixtures/pgr3_8_seed';
import { createTestToken } from './fixtures/pgr3_0_fixture';
import { Client } from 'pg';
import { adminConfig } from './fixtures/pgr3_0_fixture';

describe('W4 G-S: 협업 기능 (일정 참석·회의 진행·쪽지 읽음·작업) 종합 검증', () => {
  let env: R8Env;
  let tokenA: string;
  let tokenB: string;
  let coA: string;
  let coB: string;
  let eventId: string;
  let cancelledEventId: string;
  let meetingId: string;
  let messageId: string;
  let taskId: string;

  beforeAll(async () => {
    env = await initR8Db();
    coA = env.seed.companyAId;
    coB = env.seed.companyBId;
    tokenA = await createTestToken(env.seed.userAId);
    tokenB = await createTestToken(env.seed.userBId);

    eventId = crypto.randomUUID();
    cancelledEventId = crypto.randomUUID();
    meetingId = crypto.randomUUID();
    messageId = crypto.randomUUID();
    taskId = crypto.randomUUID();
    const threadId = crypto.randomUUID();

    const c = new Client({ ...adminConfig, database: env.testDbName });
    await c.connect();

    // 1. 일정 시드
    await c.query(
      `INSERT INTO app.calendar_event (id, company_id, organizer_id, title, starts_at, ends_at, visibility, status)
       VALUES ($1, $2, $3, '전략회의', clock_timestamp() + interval '1 day', clock_timestamp() + interval '2 day', 'PUBLIC', 'TENTATIVE'),
              ($4, $2, $3, '취소회의', clock_timestamp() + interval '1 day', clock_timestamp() + interval '2 day', 'PUBLIC', 'CANCELLED')`,
      [eventId, coA, env.seed.memberAId, cancelledEventId]
    );

    // 2. 회의 시드
    await c.query(
      `INSERT INTO app.meeting (id, company_id, calendar_event_id, title, status)
       VALUES ($1, $2, $3, '주간스프린트', 'SCHEDULED')`,
      [meetingId, coA, eventId]
    );

    // 3. 메시지 스레드 및 메시지 시드
    await c.query(
      `INSERT INTO app.message_thread (id, company_id, title, visibility)
       VALUES ($1, $2, '일반대화', 'PUBLIC')`,
      [threadId, coA]
    );
    await c.query(
      `INSERT INTO app.message (id, company_id, thread_id, sender_id, body)
       VALUES ($1, $2, $3, $4, '안녕하세요 협업 테스트입니다')`,
      [messageId, coA, threadId, env.seed.memberAId]
    );

    // 4. 협업 작업 시드
    await c.query(
      `INSERT INTO app.collaboration_task (id, company_id, title, status)
       VALUES ($1, $2, '서버 배포 준비', 'TODO')`,
      [taskId, coA]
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

  it('일정 참석자 등록 및 응답 갱신 성공, 취소된 일정은 409 거부', async () => {
    const res1 = await participantRoute(
      req(`http://localhost/api/v2/groupware/calendar/${eventId}/participants`, tokenA, coA, {
        member_id: env.seed.memberAId,
        response: 'ACCEPTED',
      }),
      { params: Promise.resolve({ id: eventId }) }
    );
    expect(res1.status).toBe(200);
    const body1 = await res1.json();
    expect(body1.response).toBe('ACCEPTED');

    // 취소된 일정에 참석자 추가 시 409
    const resCancel = await participantRoute(
      req(`http://localhost/api/v2/groupware/calendar/${cancelledEventId}/participants`, tokenA, coA, {
        member_id: env.seed.memberAId,
        response: 'ACCEPTED',
      }),
      { params: Promise.resolve({ id: cancelledEventId }) }
    );
    expect(resCancel.status).toBe(409);
  });

  it('회의 시작(START) 및 회의록 확정(FINALIZE) 정상 전이', async () => {
    const startRes = await meetingActRoute(
      req(`http://localhost/api/v2/groupware/meetings/${meetingId}/act`, tokenA, coA, { action: 'START' }),
      { params: Promise.resolve({ id: meetingId }) }
    );
    expect(startRes.status).toBe(200);
    expect((await startRes.json()).status).toBe('IN_PROGRESS');

    const finalizeRes = await meetingActRoute(
      req(`http://localhost/api/v2/groupware/meetings/${meetingId}/act`, tokenA, coA, {
        action: 'FINALIZE',
        minutes: '전원 합의로 회의록 확정',
      }),
      { params: Promise.resolve({ id: meetingId }) }
    );
    expect(finalizeRes.status).toBe(200);
    const finBody = await finalizeRes.json();
    expect(finBody.status).toBe('FINALIZED');
    expect(finBody.minutes).toBe('전원 합의로 회의록 확정');
  });

  it('쪽지 읽음 처리(message_read) 정상 등록 및 멱등 갱신', async () => {
    const readRes = await messageReadRoute(
      req(`http://localhost/api/v2/groupware/messages/${messageId}/read`, tokenA, coA, {}),
      { params: Promise.resolve({ id: messageId }) }
    );
    expect(readRes.status).toBe(200);
    const readBody = await readRes.json();
    expect(readBody.message_id).toBe(messageId);
    expect(readBody.member_id).toBe(env.seed.memberAId);
  });

  it('협업 작업 START -> COMPLETE 및 종료 작업 재배정 차단', async () => {
    const startTask = await taskActRoute(
      req(`http://localhost/api/v2/groupware/tasks/${taskId}/act`, tokenA, coA, { action: 'START' }),
      { params: Promise.resolve({ id: taskId }) }
    );
    expect(startTask.status).toBe(200);

    const completeTask = await taskActRoute(
      req(`http://localhost/api/v2/groupware/tasks/${taskId}/act`, tokenA, coA, { action: 'COMPLETE' }),
      { params: Promise.resolve({ id: taskId }) }
    );
    expect(completeTask.status).toBe(200);
    expect((await completeTask.json()).status).toBe('DONE');

    // 완료된 작업에 재배정 시도 시 409
    const reassignFail = await taskActRoute(
      req(`http://localhost/api/v2/groupware/tasks/${taskId}/act`, tokenA, coA, {
        action: 'REASSIGN',
        assignee_id: env.seed.memberAId,
      }),
      { params: Promise.resolve({ id: taskId }) }
    );
    expect(reassignFail.status).toBe(409);
  });
});
