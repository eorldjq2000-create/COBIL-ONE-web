import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { POST as createResource, GET as getList } from '../../src/app/api/v2/r/[resource]/route';
import { PATCH as updateResource, GET as getDetail } from '../../src/app/api/v2/r/[resource]/[id]/route';
import { GET as resolveGet } from '../../src/app/api/v2/recruiting/public/resolve/route';
import { POST as invitesImportPost } from '../../src/app/api/v2/hr/staff-invites/import/route';
import { createW4Env, destroyW4Env, hrRequest, type W4Env } from './fixtures/w4_h_env';

describe('W4 H server departments and recruiting resolve / staff invites import', () => {
  let env: W4Env;
  let postingId: string;

  beforeAll(async () => {
    env = await createW4Env();
    postingId = randomUUID();

    // Ensure dept_name generated column exists on org_unit if not present
    await env.admin.query(
      `ALTER TABLE app.org_unit ADD COLUMN IF NOT EXISTS dept_name text GENERATED ALWAYS AS (name) STORED;`
    );

    // Seed a job posting for resolve endpoint
    await env.admin.query(
      `INSERT INTO app.job_posting (id, company_id, branch_id, posting_no, title, opened_on, closes_on, privacy_notice_version, status)
       VALUES ($1, $2, $3, 'POST-001', '시니어 프론트엔드 개발자', CURRENT_DATE, CURRENT_DATE + interval '30 days', 'v1', 'OPEN')`,
      [postingId, env.seed.companyAId, env.seed.branchAId]
    );
  });

  afterAll(async () => {
    await destroyW4Env(env);
  });

  it('should register departments resource and manage department CRUD via /api/v2/r/departments', async () => {
    const res = await createResource(
      hrRequest(env, 'r/departments', {
        dept_name: '개발팀',
      }),
      { params: Promise.resolve({ resource: 'departments' }) }
    );

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.dept_name).toBe('개발팀');
    const deptId = body.id;

    const listRes = await getList(
      hrRequest(env, 'r/departments'),
      { params: Promise.resolve({ resource: 'departments' }) }
    );
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.rows.length).toBeGreaterThan(0);

    const updateRes = await updateResource(
      hrRequest(
        env,
        `r/departments/${deptId}`,
        {
          name: '연구개발팀',
          row_version: Number(body.row_version ?? 1),
        },
        { method: 'PATCH' }
      ),
      { params: Promise.resolve({ resource: 'departments', id: deptId }) }
    );
    expect(updateRes.status).toBe(200);
    const updated = await updateRes.json();
    expect(updated.name).toBe('연구개발팀');

    const resolveRes = await resolveGet(
      new Request(
        `http://localhost/api/v2/recruiting/public/resolve?company_code=${env.seed.companyAId}&job_id=${postingId}`,
        { method: 'GET' }
      )
    );
    expect(resolveRes.status).toBe(200);
    const resolveBody = await resolveRes.json();
    expect(resolveBody.token).toBeDefined();
    expect(resolveBody.token).toHaveLength(43);
  });

  it('validates recruiting resolve query parameters', async () => {
    const badRes = await resolveGet(
      new Request('http://localhost/api/v2/recruiting/public/resolve?company_code=test', { method: 'GET' })
    );
    expect(badRes.status).toBe(400);
  });

  it('validates and handles staff-invites import in preview and commit modes', async () => {
    const previewRes = await invitesImportPost(
      hrRequest(env, 'hr/staff-invites/import', {
        mode: 'preview',
        rows: [
          { email: 'bulk1@example.com', name: '김철수' },
          { email: 'bulk2@example.com', name: '이영희' },
        ],
      })
    );
    expect(previewRes.status).toBe(200);
    const previewBody = await previewRes.json();
    expect(previewBody.mode).toBe('preview');
    expect(previewBody.valid).toBe(2);

    const commitRes = await invitesImportPost(
      hrRequest(env, 'hr/staff-invites/import', {
        mode: 'commit',
        rows: [{ email: 'commit1@example.com', name: '박지성' }],
      })
    );
    expect(commitRes.status).toBe(200);
    const commitBody = await commitRes.json();
    expect(commitBody.mode).toBe('commit');
    expect(commitBody.created_count).toBe(1);
  });
});
