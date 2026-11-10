import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { POST as participantRoute } from '../../src/app/api/v2/groupware/calendar/[id]/participants/route';
import { POST as meetingActRoute } from '../../src/app/api/v2/groupware/meetings/[id]/act/route';
import { POST as messageReadRoute } from '../../src/app/api/v2/groupware/messages/[id]/read/route';
import { POST as taskActRoute } from '../../src/app/api/v2/groupware/tasks/[id]/act/route';
import { POST as resourcePost } from '../../src/app/api/v2/r/[resource]/route';
import { initR8Db, cleanupR8Db, R8Env } from './fixtures/pgr3_8_seed';
import { createTestToken } from './fixtures/pgr3_0_fixture';
import { Client } from 'pg';
import { adminConfig } from './fixtures/pgr3_0_fixture';

describe('W4 G-S: 협업 기능 (일정 참석·회의 진행·쪽지 읽음·작업) 종합 검증', () => {
  let env: R8Env;
  let tokenA: string, tokenA2: string, coA: string;
  let eventId: string, cancelledEventId: string, meetingId: string;
  let messageId: string, privateMsgId: string, taskId: string;

  beforeAll(async () => {
    env = await initR8Db();
    coA = env.seed.companyAId;
    tokenA = await createTestToken(env.seed.userAId);
    tokenA2 = await createTestToken(env.seed.userBId);

    eventId = crypto.randomUUID();
    cancelledEventId = crypto.randomUUID();
    meetingId = crypto.randomUUID();
    messageId = crypto.randomUUID();
    privateMsgId = crypto.randomUUID();
    taskId = crypto.randomUUID();
    const threadId = crypto.randomUUID();
    const privThreadId = crypto.randomUUID();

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
    // 3. 메시지 스레드 및 메시지 시드 (PUBLIC & PRIVATE)
    await c.query(
      `INSERT INTO app.message_thread (id, company_id, title, visibility)
       VALUES ($1, $3, '일반대화', 'PUBLIC'), ($2, $3, '비밀대화', 'PRIVATE')`,
      [threadId, privThreadId, coA]
    );
    await c.query(
      `INSERT INTO app.message (id, company_id, thread_id, sender_id, body)
       VALUES ($1, $3, $4, $5, '공개 쪽지'), ($2, $3, $6, $5, '비밀 쪽지')`,
      [messageId, privateMsgId, coA, threadId, env.seed.memberAId, privThreadId]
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
    expect((await res1.json()).response).toBe('ACCEPTED');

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

    const finalizeRes = await meetingActRoute(
      req(`http://localhost/api/v2/groupware/meetings/${meetingId}/act`, tokenA, coA, {
        action: 'FINALIZE',
        minutes: '전원 합의로 회의록 확정',
      }),
      { params: Promise.resolve({ id: meetingId }) }
    );
    expect(finalizeRes.status).toBe(200);
    expect((await finalizeRes.json()).status).toBe('FINALIZED');
  });

  it('쪽지 읽음: PUBLIC 스레드 정상 읽음, PRIVATE 스레드 비참여자 403 거부', async () => {
    // 1. PUBLIC 스레드 읽음 처리 성공
    const readRes = await messageReadRoute(
      req(`http://localhost/api/v2/groupware/messages/${messageId}/read`, tokenA, coA, {}),
      { params: Promise.resolve({ id: messageId }) }
    );
    expect(readRes.status).toBe(200);
    expect((await readRes.json()).message_id).toBe(messageId);

    // 2. PRIVATE 스레드에 비참여자가 읽음 시도 시 403 거부
    const privFail = await messageReadRoute(
      req(`http://localhost/api/v2/groupware/messages/${privateMsgId}/read`, tokenA2, coA, {}),
      { params: Promise.resolve({ id: privateMsgId }) }
    );
    expect(privFail.status).toBe(403);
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

    const reassignFail = await taskActRoute(
      req(`http://localhost/api/v2/groupware/tasks/${taskId}/act`, tokenA, coA, {
        action: 'REASSIGN', assignee_id: env.seed.memberAId,
      }),
      { params: Promise.resolve({ id: taskId }) }
    );
    expect(reassignFail.status).toBe(409);
  });

  it('should create collaboration task and toggle status via /api/v2/groupware/tasks/[id]/act', async () => {
    const taskRes = await resourcePost(
      req(`http://localhost/api/v2/r/collaboration-tasks`, tokenA, coA, {
        title: '신규 협업 업무', assignee_id: env.seed.memberAId, due_date: '2026-11-30',
      }),
      { params: Promise.resolve({ resource: 'collaboration-tasks' }) }
    );
    expect(taskRes.status).toBe(201);
    const createdTask = await taskRes.json();
    const createdTaskId = createdTask.id;

    const actRes = await taskActRoute(
      req(`http://localhost/api/v2/groupware/tasks/${createdTaskId}/act`, tokenA, coA, { action: 'COMPLETE' }),
      { params: Promise.resolve({ id: createdTaskId }) }
    );
    expect(actRes.status).toBe(200);
    const actBody = await actRes.json();
    expect(actBody.status).toBe('DONE');

    const eventRes = await resourcePost(
      req(`http://localhost/api/v2/r/calendar-events`, tokenA, coA, {
        organizer_id: env.seed.memberAId, title: '전사 워크숍',
        starts_at: '2026-12-01T09:00:00+09:00', ends_at: '2026-12-01T18:00:00+09:00',
        recurrence_rule: null, visibility: 'COMPANY',
      }),
      { params: Promise.resolve({ resource: 'calendar-events' }) }
    );
    expect(eventRes.status).toBe(201);
  });
});
