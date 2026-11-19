import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GET as publicRead } from '../../src/app/api/v2/recruiting/public/[token]/route';
import { POST as uploadIntent } from '../../src/app/api/v2/recruiting/public/[token]/upload-intent/route';
import { POST as publicSubmit } from '../../src/app/api/v2/recruiting/public/[token]/submit/route';
import { POST as hireApp } from '../../src/app/api/v2/recruiting/applications/[id]/hire/route';
import { GET as downloadApp } from '../../src/app/api/v2/recruiting/applications/[id]/download/route';
import { PATCH as rPatch } from '../../src/app/api/v2/r/[resource]/[id]/route';
import { POST as rPost } from '../../src/app/api/v2/r/[resource]/route';
import { createW4Env, destroyW4Env, hrRequest, type W4Env } from './fixtures/w4_h_env';
import { createTestToken } from './fixtures/pgr3_0_fixture';

describe('W4 H recruiting HTTP boundaries with real PostgreSQL', () => {
  let env: W4Env;
  let candidateId: string;
  let postingId: string;
  let applicationId: string;
  let fileId: string;
  let employeeId: string;
  let cycleId: string;
  let evaluationId: string;
  let educationId: string;
  const validToken = randomBytes(32).toString('base64url');

  beforeAll(async () => {
    env = await createW4Env();
    candidateId = randomUUID();
    postingId = randomUUID();
    applicationId = randomUUID();
    fileId = randomUUID();

    await env.admin.query(
      `INSERT INTO app.candidate (id, company_id, branch_id, name_ciphertext, email_hmac, status, consented_at, retention_until)
       VALUES ($1, $2, $3, '\\x0102'::bytea, 'hmac_test', 'ACTIVE', now(), CURRENT_DATE + interval '30 days')`,
      [candidateId, env.seed.companyAId, env.seed.branchAId]
    );

    await env.admin.query(
      `INSERT INTO app.job_posting (id, company_id, branch_id, posting_no, title, opened_on, closes_on, privacy_notice_version, status)
       VALUES ($1, $2, $3, $4, 'Software Engineer', CURRENT_DATE, CURRENT_DATE + interval '30 days', 'v1', 'OPEN')`,
      [postingId, env.seed.companyAId, env.seed.branchAId, postingId]
    );

    await env.admin.query(
      `INSERT INTO app.application (id, company_id, branch_id, job_posting_id, candidate_id, applied_at, status)
       VALUES ($1, $2, $3, $4, $5, now(), 'OFFERED')`,
      [applicationId, env.seed.companyAId, env.seed.branchAId, postingId, candidateId]
    );

    await env.admin.query(
      `INSERT INTO app.file_object (id, company_id, branch_id, bucket, object_key, original_name, mime_type, size_bytes, sha256, status)
       VALUES ($1, $2, $3, 'resumes', 'path/resume.pdf', 'resume.pdf', 'application/pdf', 1024, $4, 'AVAILABLE')`,
      [fileId, env.seed.companyAId, env.seed.branchAId, 'a'.repeat(64)]
    );

    await env.admin.query(
      `INSERT INTO app.file_link (id, company_id, branch_id, file_object_id, owner_type, owner_id, purpose)
       VALUES ($1, $2, $3, $4, 'application', $5, 'resume')`,
      [randomUUID(), env.seed.companyAId, env.seed.branchAId, fileId, applicationId]
    );

    employeeId = randomUUID();
    await env.admin.query(
      `INSERT INTO app.employee (id, company_id, branch_id, employee_no, name, hired_on, status)
       VALUES ($1, $2, $3, 'EMP_TEST_01', '홍길동', '2026-01-01', 'ACTIVE')`,
      [employeeId, env.seed.companyAId, env.seed.branchAId]
    );

    cycleId = randomUUID();
    await env.admin.query(
      `INSERT INTO app.evaluation_cycle (id, company_id, branch_id, name, starts_on, ends_on, status)
       VALUES ($1, $2, $3, '2026 하반기', '2026-07-01', '2026-12-31', 'ACTIVE')`,
      [cycleId, env.seed.companyAId, env.seed.branchAId]
    );

    evaluationId = randomUUID();
    await env.admin.query(
      `INSERT INTO app.evaluation (id, company_id, branch_id, cycle_id, employee_id, evaluator_id, status, mbo_status, row_version)
       VALUES ($1, $2, $3, $4, $5, $5, 'DRAFT', 'SELF_PENDING', 1)`,
      [evaluationId, env.seed.companyAId, env.seed.branchAId, cycleId, employeeId]
    );

    educationId = randomUUID();
    await env.admin.query(
      `INSERT INTO app.statutory_education (id, company_id, branch_id, code, name, category, legal_frequency_months, target_audience, status)
       VALUES ($1, $2, $3, 'EDU_COMP_01', '개인정보보호 교육', '법정필수', 12, '전사', 'ACTIVE')`,
      [educationId, env.seed.companyAId, env.seed.branchAId]
    );
  });

  afterAll(async () => { await destroyW4Env(env); });

  it('validates public recruiting token format and denies unauthorized bypass', async () => {
    const invalid = await publicRead(hrRequest(env, 'recruiting/public/invalid-short'),
      { params: Promise.resolve({ token: 'invalid-short' }) });
    expect(invalid.status).toBe(404);

    const valid = await publicRead(hrRequest(env, `recruiting/public/${validToken}`),
      { params: Promise.resolve({ token: validToken }) });
    expect(valid.status).toBe(503);
    const body = await valid.json();
    expect(body.error?.code).toBe('W4_RECRUITING_PUBLIC_PRINCIPAL_UNAVAILABLE');
  });

  it('strictly validates upload intent and submit payloads', async () => {
    const badIntent = await uploadIntent(
      hrRequest(env, `recruiting/public/${validToken}/upload-intent`, { mime_type: 'image/png', size_bytes: 100 }),
      { params: Promise.resolve({ token: validToken }) }
    );
    expect(badIntent.status).toBe(400);

    const goodIntent = await uploadIntent(
      hrRequest(env, `recruiting/public/${validToken}/upload-intent`, {
        mime_type: 'application/pdf', size_bytes: 2048, sha256: 'b'.repeat(64),
      }),
      { params: Promise.resolve({ token: validToken }) }
    );
    expect(goodIntent.status).toBe(503);

    const badConsent = await publicSubmit(
      hrRequest(env, `recruiting/public/${validToken}/submit`, {
        company_code: 'COMP_A', name: 'Applicant', email: 'test@example.com', file_id: fileId,
        consent: { accepted: false, privacy_notice_version: 'v1' },
      }),
      { params: Promise.resolve({ token: validToken }) }
    );
    expect(badConsent.status).toBe(400);
  });

  it('verifies application status, retention, and row_version on hiring', async () => {
    const aal1 = await createTestToken(env.seed.userAId, { aal: 'aal1' });
    const aal1Hire = await hireApp(
      hrRequest(env, `recruiting/applications/${applicationId}/hire`, {
        row_version: 1, employee_no: 'EMP_NEW', hired_on: '2026-11-01',
      }, { token: aal1 }),
      { params: Promise.resolve({ id: applicationId }) }
    );
    expect(aal1Hire.status).toBe(403);

    const staleHire = await hireApp(
      hrRequest(env, `recruiting/applications/${applicationId}/hire`, {
        row_version: 999, employee_no: 'EMP_NEW', hired_on: '2026-11-01',
      }),
      { params: Promise.resolve({ id: applicationId }) }
    );
    expect(staleHire.status).toBe(409);

    const validHire = await hireApp(
      hrRequest(env, `recruiting/applications/${applicationId}/hire`, {
        row_version: 1, employee_no: 'EMP_NEW', hired_on: '2026-11-01',
      }),
      { params: Promise.resolve({ id: applicationId }) }
    );
    expect(validHire.status).toBe(503);
    const json = await validHire.json();
    expect(json.error?.code).toBe('W4_RECRUITING_HIRE_SEATS_UNAVAILABLE');
  });

  it('protects sensitive resume document download and enforces MFA', async () => {
    const notFound = await downloadApp(
      hrRequest(env, `recruiting/applications/${applicationId}/download?file_id=${randomUUID()}`),
      { params: Promise.resolve({ id: applicationId }) }
    );
    expect(notFound.status).toBe(404);

    const downloadReq = hrRequest(env, `recruiting/applications/${applicationId}/download?file_id=${fileId}`);
    const res = await downloadApp(downloadReq, { params: Promise.resolve({ id: applicationId }) });
    expect(res.status).toBe(503);
    const body = await res.json();
    expect(body.error?.code).toBe('W4_SENSITIVE_DOWNLOAD_UNAVAILABLE');

    const aal1 = await createTestToken(env.seed.userAId, { aal: 'aal1' });
    const aal1Req = hrRequest(env, `recruiting/applications/${applicationId}/download?file_id=${fileId}`, undefined, { token: aal1 });
    expect((await downloadApp(aal1Req, { params: Promise.resolve({ id: applicationId }) })).status).toBe(403);
  });

  it('채용 확정은 좌석·신원 합류 전까지 막혀 있고 아무것도 바뀌지 않는다(W4_RECRUITING_HIRE_SEATS_UNAVAILABLE), 평가·교육 등록은 v2 로 동작한다', async () => {
    const appBefore = (await env.admin.query(
      'SELECT status, row_version::text FROM app.application WHERE id = $1',
      [applicationId]
    )).rows[0];

    const aal2 = await createTestToken(env.seed.userAId, { aal: 'aal2' });
    const hireRes = await hireApp(
      hrRequest(env, `recruiting/applications/${applicationId}/hire`, {
        row_version: 1, employee_no: 'EMP_HIRED_01', hired_on: '2026-11-01',
      }, { token: aal2 }),
      { params: Promise.resolve({ id: applicationId }) }
    );
    expect(hireRes.status).toBe(503);
    const hireJson = await hireRes.json();
    expect(hireJson.error?.code).toBe('W4_RECRUITING_HIRE_SEATS_UNAVAILABLE');

    const appAfter = (await env.admin.query(
      'SELECT status, row_version::text FROM app.application WHERE id = $1',
      [applicationId]
    )).rows[0];
    expect(appAfter.status).toBe(appBefore.status);
    expect(appAfter.row_version).toBe(appBefore.row_version);

    const empAfter = await env.admin.query(
      'SELECT id FROM app.employee WHERE employee_no = $1',
      ['EMP_HIRED_01']
    );
    expect(empAfter.rows.length).toBe(0);

    const mboPatchRes = await rPatch(
      hrRequest(env, `r/evaluations/${evaluationId}`, {
        self_score: '85.50',
        mbo_status: 'MANAGER_PENDING',
        row_version: 1,
      }, { method: 'PATCH' }),
      { params: Promise.resolve({ resource: 'evaluations', id: evaluationId }) }
    );
    expect(mboPatchRes.status).toBe(200);

    const eduRegRes = await rPost(
      hrRequest(env, 'r/education-registrations', {
        education_id: educationId,
        employee_id: employeeId,
        registered_at: new Date().toISOString(),
        notes: '채용 후 법정의무교육 신청',
      }),
      { params: Promise.resolve({ resource: 'education-registrations' }) }
    );
    expect(eduRegRes.status).toBe(201);
  });
});
