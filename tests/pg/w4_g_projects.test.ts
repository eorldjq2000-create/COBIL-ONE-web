import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import crypto from 'node:crypto';
import { POST as projectActRoute } from '../../src/app/api/v2/groupware/projects/[id]/act/route';
import { POST as timesheetActRoute } from '../../src/app/api/v2/groupware/timesheets/[id]/act/route';
import { POST as resourcePostRoute } from '../../src/app/api/v2/r/[resource]/route';
import { initR8Db, cleanupR8Db, R8Env } from './fixtures/pgr3_8_seed';
import { createTestToken } from './fixtures/pgr3_0_fixture';
import { Client } from 'pg';
import { adminConfig } from './fixtures/pgr3_0_fixture';

describe('W4 G-S: 프로젝트 및 공수(timesheet) 액션 불변식 검증', () => {
  let env: R8Env;
  let tokenA: string;
  let tokenB: string;
  let coA: string;
  let projectId: string;
  let completedProjId: string;
  let otherProjId: string;
  let otherTaskId: string;
  let timesheetId: string;

  beforeAll(async () => {
    env = await initR8Db();
    coA = env.seed.companyAId;
    tokenA = await createTestToken(env.seed.userAId);
    tokenB = await createTestToken(env.seed.userBId);

    projectId = crypto.randomUUID();
    completedProjId = crypto.randomUUID();
    otherProjId = crypto.randomUUID();
    otherTaskId = crypto.randomUUID();
    timesheetId = crypto.randomUUID();

    const c = new Client({ ...adminConfig, database: env.testDbName });
    await c.connect();

    // 1. 활성 프로젝트 및 완료 프로젝트 시드
    await c.query(
      `INSERT INTO app.project (id, company_id, project_code, name, starts_on, ends_on, status)
       VALUES ($1, $2, 'PRJ-W4-01', '차세대 그룹웨어', '2026-01-01', '2026-12-31', 'PLANNED'),
              ($3, $2, 'PRJ-W4-DONE', '종료된 프로젝트', '2025-01-01', '2025-12-31', 'COMPLETED'),
              ($4, $2, 'PRJ-W4-OTHER', '타 프로젝트', '2026-01-01', '2026-12-31', 'ACTIVE')`,
      [projectId, coA, completedProjId, otherProjId]
    );

    // 2. 타 프로젝트의 태스크
    await c.query(
      `INSERT INTO app.project_task (id, company_id, project_id, title, status)
       VALUES ($1, $2, $3, '타 프로젝트 작업', 'TODO')`,
      [otherTaskId, coA, otherProjId]
    );

    // 3. 공수(timesheet) 시드
    await c.query(
      `INSERT INTO app.timesheet (id, company_id, member_id, project_id, work_date, minutes, status)
       VALUES ($1, $2, $3, $4, '2026-06-01', 120, 'DRAFT')`,
      [timesheetId, coA, env.seed.memberAId, projectId]
    );

    await c.end();
  });

  afterAll(async () => {
    await cleanupR8Db(env?.testDbName);
  });

  function req(url: string, token: string, body: Record<string, unknown>) {
    return new Request(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
        'x-company-id': coA,
        'idempotency-key': crypto.randomUUID(),
      },
      body: JSON.stringify(body),
    });
  }

  it('프로젝트 ACTIVATE 성공 및 역전 기간 멤버 추가 시 400 거부', async () => {
    const actRes = await projectActRoute(
      req(`http://localhost/api/v2/groupware/projects/${projectId}/act`, tokenA, { action: 'ACTIVATE' }),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(actRes.status).toBe(200);
    expect((await actRes.json()).status).toBe('ACTIVE');

    // 역전 기간 (valid_from > valid_to) 거부
    const invertRes = await projectActRoute(
      req(`http://localhost/api/v2/groupware/projects/${projectId}/act`, tokenA, {
        action: 'ADD_MEMBER',
        member_id: env.seed.memberAId,
        valid_from: '2026-06-01',
        valid_to: '2026-05-01',
      }),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(invertRes.status).toBe(400);

    // 정상 멤버 추가 성공
    const normalMemberRes = await projectActRoute(
      req(`http://localhost/api/v2/groupware/projects/${projectId}/act`, tokenA, {
        action: 'ADD_MEMBER',
        member_id: env.seed.memberAId,
        valid_from: '2026-06-01',
        valid_to: '2026-10-01',
      }),
      { params: Promise.resolve({ id: projectId }) }
    );
    expect(normalMemberRes.status).toBe(200);
  });

  it('종료된 프로젝트에는 멤버 추가 불가(409)', async () => {
    const doneRes = await projectActRoute(
      req(`http://localhost/api/v2/groupware/projects/${completedProjId}/act`, tokenA, {
        action: 'ADD_MEMBER',
        member_id: env.seed.memberAId,
        valid_from: '2026-01-01',
      }),
      { params: Promise.resolve({ id: completedProjId }) }
    );
    expect(doneRes.status).toBe(409);
  });

  it('공수 제출(SUBMIT) -> 승인(APPROVE) -> 정정(ADJUST) 정상 흐름 및 음수 공수 차단', async () => {
    // 1. 제출
    const subRes = await timesheetActRoute(
      req(`http://localhost/api/v2/groupware/timesheets/${timesheetId}/act`, tokenA, { action: 'SUBMIT' }),
      { params: Promise.resolve({ id: timesheetId }) }
    );
    expect(subRes.status).toBe(200);

    // 2. 승인
    const appRes = await timesheetActRoute(
      req(`http://localhost/api/v2/groupware/timesheets/${timesheetId}/act`, tokenA, { action: 'APPROVE' }),
      { params: Promise.resolve({ id: timesheetId }) }
    );
    expect(appRes.status).toBe(200);
    expect((await appRes.json()).status).toBe('APPROVED');

    // 3. 음수/0분 정정 시도 차단 (400)
    const negRes = await timesheetActRoute(
      req(`http://localhost/api/v2/groupware/timesheets/${timesheetId}/act`, tokenA, {
        action: 'ADJUST',
        minutes: -30,
      }),
      { params: Promise.resolve({ id: timesheetId }) }
    );
    expect(negRes.status).toBe(400);

    // 4. 정상 정정 (120분 -> 180분)
    const adjRes = await timesheetActRoute(
      req(`http://localhost/api/v2/groupware/timesheets/${timesheetId}/act`, tokenA, {
        action: 'ADJUST',
        minutes: 180,
      }),
      { params: Promise.resolve({ id: timesheetId }) }
    );
    expect(adjRes.status).toBe(200);
    const adjBody = await adjRes.json();
    expect(adjBody.minutes).toBe(180);
    expect(adjBody.status).toBe('SUBMITTED');
  });

  it('should create project, transition status to ACTIVE, and create project task via v2', async () => {
    const projRes = await resourcePostRoute(
      req('http://localhost/api/v2/r/projects', tokenA, {
        project_code: 'PRJ-W4-V2',
        name: 'V2 프로젝트',
        starts_on: '2026-06-01',
      }),
      { params: Promise.resolve({ resource: 'projects' }) }
    );
    expect(projRes.status).toBe(201);
    const projBody = await projRes.json();
    const projId = projBody.id;

    const actRes = await projectActRoute(
      req(`http://localhost/api/v2/groupware/projects/${projId}/act`, tokenA, { action: 'ACTIVATE' }),
      { params: Promise.resolve({ id: projId }) }
    );
    expect(actRes.status).toBe(200);
    const actBody = await actRes.json();
    expect(actBody.status).toBe('ACTIVE');

    const taskRes = await resourcePostRoute(
      req('http://localhost/api/v2/r/project-tasks', tokenA, {
        project_id: projId,
        parent_id: null,
        title: '신규 v2 업무',
        planned_minutes: 120,
      }),
      { params: Promise.resolve({ resource: 'project-tasks' }) }
    );
    expect(taskRes.status).toBe(201);
    const taskBody = await taskRes.json();
    expect(taskBody.planned_minutes).toBe(120);
  });
});
