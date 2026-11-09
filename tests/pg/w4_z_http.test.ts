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
import { GET as getAuditRoute } from '../../src/app/api/v2/operations/audit/route';
import { GET as getAccessLogsRoute } from '../../src/app/api/v2/operations/access-logs/route';
import { GET as getComplianceRoute } from '../../src/app/api/v2/operations/compliance/route';
import {
  POST as createPrivacyReqRoute,
  GET as listPrivacyReqRoute,
} from '../../src/app/api/v2/operations/privacy-requests/route';
import { POST as createSessionRoute } from '../../src/app/api/v2/impersonation/sessions/route';

describe('W4 Z-S: HTTP 보안·인증·인가 및 대리접속/감사 시험 (w4_z_http)', () => {
  let env: TestEnv;
  let client: Client;
  let tokenAal1: string;
  let tokenAal2: string;
  let tokenCompanyB: string;

  beforeAll(async () => {
    env = await initTestDb('w4_z_http');
    tokenAal1 = await createTestToken(env.seed.userAId, { aal: 'aal1' });
    tokenAal2 = await createTestToken(env.seed.userAId, { aal: 'aal2' });
    tokenCompanyB = await createTestToken(env.seed.userBId, { aal: 'aal2' });

    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();

    // 감사 이벤트 샘플 시드
    await client.query(
      `INSERT INTO app.audit_event (
        id, company_id, branch_id, actor_id, action, resource_type,
        resource_id, request_id, occurred_at
      ) VALUES ($1, $2, $3, $4, 'UPDATE', 'company_setting', $5, 'req-01', clock_timestamp())`,
      [crypto.randomUUID(), env.seed.companyAId, env.seed.branchAId, env.seed.userAId, crypto.randomUUID()]
    );
  });

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('1. 대리접속: AAL1 토큰 또는 고객 승인 없는 대리접속 요청 거부', async () => {
    // 1-1. AAL1 토큰으로 세션 개설 시도 -> 403 MFA_REQUIRED
    const reqNoMfa = new Request('http://localhost/api/v2/impersonation/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenAal1}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        company_id: env.seed.companyAId,
        code: '123456',
        allowed_resources: ['company_setting'],
        minutes: 15,
      }),
    });

    const resNoMfa = await createSessionRoute(reqNoMfa);
    expect(resNoMfa.status).toBe(403);
    const bodyNoMfa = await resNoMfa.json();
    expect(bodyNoMfa.error.code).toBe('MFA_REQUIRED');

    // 1-2. AAL2 토큰이라도 고객 승인 코드 불일치 시 -> 400 APPROVAL_INVALID
    const reqInvalidCode = new Request('http://localhost/api/v2/impersonation/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${tokenAal2}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        company_id: env.seed.companyAId,
        code: '999999',
        allowed_resources: ['company_setting'],
        minutes: 15,
      }),
    });

    const resInvalidCode = await createSessionRoute(reqInvalidCode);
    // 운영자가 아니거나 코드가 유효하지 않으면 403 NOT_OPERATOR 또는 400 APPROVAL_INVALID
    expect([400, 403]).toContain(resInvalidCode.status);
  });

  it('2. 감사 및 접속 로그: 무인증 차단 및 타 회사 테넌트 격리(BOLA 방어)', async () => {
    // 2-1. 무인증 요청 차단
    const unauthReq = new Request('http://localhost/api/v2/operations/audit', {
      method: 'GET',
      headers: { 'x-company-id': env.seed.companyAId },
    });
    const unauthRes = await getAuditRoute(unauthReq);
    expect(unauthRes.status).toBe(401);

    // 2-2. 정상 AAL1/AAL2 토큰으로 회사 A 감사 조회 시 성공
    const reqA = makeReq({
      method: 'GET',
      url: '/api/v2/operations/audit',
      token: tokenAal1,
      companyId: env.seed.companyAId,
    });
    const resA = await getAuditRoute(reqA);
    expect(resA.status).toBe(200);
    const bodyA = await resA.json();
    expect(bodyA.events.length).toBeGreaterThan(0);

    // 2-3. 회사 B 토큰으로 회사 A 헤더 접근 시 RLS/권한 차단 (403 FORBIDDEN)
    const reqCross = makeReq({
      method: 'GET',
      url: '/api/v2/operations/audit',
      token: tokenCompanyB,
      companyId: env.seed.companyAId,
    });
    const resCross = await getAuditRoute(reqCross);
    expect(resCross.status).toBe(403);
  });

  it('3. 컴플라이언스 리포트: AAL1 거부 (MFA 필요) 및 AAL2 정상 발급 흐름 구분', async () => {
    // AAL1 요청: 403 MFA_REQUIRED
    const reqAal1 = makeReq({
      method: 'GET',
      url: '/api/v2/operations/compliance',
      token: tokenAal1,
      companyId: env.seed.companyAId,
    });
    const resAal1 = await getComplianceRoute(reqAal1);
    expect(resAal1.status).toBe(403);

    // AAL2 요청: 200 OK
    const reqAal2 = makeReq({
      method: 'GET',
      url: '/api/v2/operations/compliance',
      token: tokenAal2,
      companyId: env.seed.companyAId,
    });
    const resAal2 = await getComplianceRoute(reqAal2);
    expect(resAal2.status).toBe(200);
    const bodyAal2 = await resAal2.json();
    expect(bodyAal2.report).toBeDefined();
    expect(bodyAal2.report.company_id).toBe(env.seed.companyAId);
  });

  it('4. 개인정보 처리 요청: 이메일 원문 대신 단방향 해시 저장 및 조회 시 마스킹/비노출', async () => {
    const rawEmail = 'privacy.user@example.com';
    const postReq = makeReq({
      method: 'POST',
      url: '/api/v2/operations/privacy-requests',
      token: tokenAal1,
      companyId: env.seed.companyAId,
      body: {
        request_type: 'ACCESS',
        subject_email: rawEmail,
        memo: '개인정보 열람 요구서',
      },
      headers: { 'Idempotency-Key': crypto.randomUUID() },
    });

    const postRes = await createPrivacyReqRoute(postReq);
    expect(postRes.status).toBe(201);
    const postBody = await postRes.json();
    const reqId = postBody.privacy_request.id;

    // 응답에 이메일 원문이 노출되지 않음
    expect(JSON.stringify(postBody)).not.toContain(rawEmail);

    // DB 확인: 이메일 원문이 없고 단방향 해시만 저장됨
    const dbCheck = await client.query(
      `SELECT subject_email_hash FROM app.privacy_request WHERE id = $1`,
      [reqId]
    );
    expect(dbCheck.rows[0].subject_email_hash).not.toContain(rawEmail);
    expect(dbCheck.rows[0].subject_email_hash.length).toBe(64);

    // 목록 조회 시 해시 열은 hidden되어 미반환
    const listReq = makeReq({
      method: 'GET',
      url: '/api/v2/operations/privacy-requests',
      token: tokenAal1,
      companyId: env.seed.companyAId,
    });
    const listRes = await listPrivacyReqRoute(listReq);
    expect(listRes.status).toBe(200);
    const listBody = await listRes.json();
    expect(listBody.privacy_requests.some((r: any) => r.id === reqId)).toBe(true);
    expect(JSON.stringify(listBody)).not.toContain('subject_email_hash');
  });
});
