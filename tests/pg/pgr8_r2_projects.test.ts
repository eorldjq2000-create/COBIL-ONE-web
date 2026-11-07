import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import { initR8R2Db, cleanupR8R2Db, R8R2Env } from './fixtures/pgr8_r2_fixture';
import { api } from './fixtures/pgr3_7_helper';
import { adminConfig } from './fixtures/pgr3_0_fixture';

describe('PGR8-R2: 과제 계획 분과 작업 실적 분 분리', () => {
  let env: R8R2Env;
  beforeAll(async () => { env = await initR8R2Db(); });
  afterAll(async () => { await cleanupR8R2Db(env?.testDbName); });
  const own = () => ({ token: env.tokenA, companyId: env.seed.companyAId });
  const other = () => ({ token: env.tokenB, companyId: env.seed.companyBId });

  it('project-tasks: 계획 시간을 분으로 환산해 생성·단건·목록·수정, 회사 격리', async () => {
    const plannedHours = 8 + 20 / 60;
    const res = await api.create('project-tasks', { ...own(), body: {
      project_id: env.ids.project, title: '계획 공수 과제', planned_minutes: Math.round(plannedHours * 60),
    } });
    expect(res.status).toBe(201);
    expect(res.body.planned_minutes).toBe(500);
    const id = res.body.id;
    const getRes = await api.get('project-tasks', { ...own(), id });
    expect(getRes.status).toBe(200);
    expect(getRes.body.planned_minutes).toBe(500);
    const list = await api.list('project-tasks', { ...own(), search: { project_id: env.ids.project } });
    expect(list.status).toBe(200);
    expect(list.body.rows.find((r: any) => r.id === id)?.planned_minutes).toBe(500);
    expect((await api.get('project-tasks', { ...other(), id })).status).toBe(404);
    const foreign = await api.list('project-tasks', { ...other(), search: { project_id: env.ids.project } });
    expect(foreign.status).toBe(200);
    expect(foreign.body.rows.some((r: any) => r.id === id)).toBe(false);
    const patched = await api.patch('project-tasks', { ...own(), id, body: { row_version: 1, planned_minutes: 600 } });
    expect(patched.status).toBe(200);
    expect(patched.body.planned_minutes).toBe(600);
  });

  it('timesheets: 과제별 실적 생성·목록·회사 격리, 승인 전이와 잠금', async () => {
    const res = await api.create('timesheets', { ...own(), body: {
      member_id: env.seed.memberAId, project_id: env.ids.project, project_task_id: env.ids.task,
      work_date: '2026-03-01', minutes: 480,
    } });
    expect(res.status).toBe(201);
    expect(res.body.minutes).toBe(480);
    expect(res.body.status).toBe('DRAFT');
    expect(res.body.planned_minutes).toBeUndefined();
    const id = res.body.id;
    const getRes = await api.get('timesheets', { ...own(), id });
    expect(getRes.status).toBe(200);
    expect(getRes.body.minutes).toBe(480);
    const listRes = await api.list('timesheets', { ...own(), search: { project_task_id: env.ids.task } });
    expect(listRes.status).toBe(200);
    expect(listRes.body.rows.some((r: any) => r.id === id)).toBe(true);
    expect((await api.get('timesheets', { ...other(), id })).status).toBe(404);
    const invalid = await api.transition('timesheets', { ...own(), id, body: { from: 'DRAFT', to: 'APPROVED' } });
    expect(invalid.status).toBe(400);
    const submitted = await api.transition('timesheets', { ...own(), id, body: { from: 'DRAFT', to: 'SUBMITTED' } });
    expect(submitted.status).toBe(200);
    expect(submitted.body.status).toBe('SUBMITTED');
    const locked = await api.patch('timesheets', { ...own(), id, body: { row_version: 2, minutes: 500 } });
    expect(locked.status).toBe(409);
    const approved = await api.transition('timesheets', { ...own(), id, body: { from: 'SUBMITTED', to: 'APPROVED' } });
    expect(approved.status).toBe(200);
    expect(approved.body.status).toBe('APPROVED');
  });

  it('계획 분은 과제 열에만 존재, 잘못된 단위·범위 입력은 400', async () => {
    const pg = new Client({ ...adminConfig, database: env.testDbName });
    await pg.connect();
    try {
      const cols = await pg.query(`SELECT table_name FROM information_schema.columns
        WHERE table_schema = 'app' AND column_name = 'planned_minutes'`);
      expect(cols.rows.map((r) => r.table_name)).toEqual(['project_task']);
    } finally { await pg.end(); }
    for (const value of [-1, 0.5, 2147483648, '60', '']) {
      const invalid = await api.create('project-tasks', { ...own(), body: {
        project_id: env.ids.project, title: '잘못된 계획 공수', planned_minutes: value,
      } });
      expect(invalid.status, String(value)).toBe(400);
    }
    const badTimesheet = await api.create('timesheets', { ...own(), body: {
      member_id: env.seed.memberAId, project_task_id: env.ids.task, work_date: '2026-03-02',
      minutes: 60, planned_minutes: 500,
    } });
    expect(badTimesheet.status).toBe(400);
  });
});
