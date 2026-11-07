import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import {
  initTestDb, cleanupTestDb, createTestToken, makeReq, TestEnv, adminConfig,
} from './fixtures/pgr3_0_fixture';
import { seedPgr8R4Data } from './fixtures/pgr8_r4_seed';
import { GET as getList, POST as createResource } from '../../src/app/api/v2/r/[resource]/route';
import { GET as getDetail } from '../../src/app/api/v2/r/[resource]/[id]/route';
import { POST as transitionResource } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';

describe('PGR8-R4: privacy-requests 및 support-access 자원 테스트', () => {
  let env: TestEnv;
  let tokenA: string;
  let client: Client;
  let privacyReqId: string;
  let supportAccessId: string;
  let companyBPrivacyId: string;

  const request = (method: string, url: string, body?: Record<string, unknown>) => makeReq({
    method, url, body, token: tokenA, companyId: env.seed.companyAId,
  });

  beforeAll(async () => {
    env = await initTestDb('pgr8_r4_priv_supp');
    tokenA = await createTestToken(env.seed.userAId);

    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    await seedPgr8R4Data(client, env.seed);

    // 회사 B privacy_request 데이터 시드 (격리 테스트용)
    companyBPrivacyId = crypto.randomUUID();
    const hashB = crypto.createHash('sha256').update('user-b@example.com').digest('hex');
    await client.query(
      `INSERT INTO app.privacy_request (
        id, company_id, request_type, subject_email_hash, due_at, status
      ) VALUES ($1, $2, 'ACCESS', $3, clock_timestamp() + interval '10 days', 'RECEIVED')`,
      [companyBPrivacyId, env.seed.companyBId, hashB]
    );
  });

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  describe('privacy-requests 자원 테스트', () => {
    const rawEmail = 'customer@cobil.kr';
    const emailHash = crypto.createHash('sha256').update(rawEmail).digest('hex');

    it('1. 생성 201: 정보주체 요청 등록 (해시 보관, 10일 후 due_at)', async () => {
      const dueAt = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString();
      const body = {
        request_type: 'DELETION',
        subject_email_hash: emailHash,
        due_at: dueAt,
        memo: '회원 탈퇴 및 개인정보 삭제 요청',
      };

      const req = request('POST', '/api/v2/r/privacy-requests', body);

      const res = await createResource(req, {
        params: Promise.resolve({ resource: 'privacy-requests' }),
      });

      expect(res.status).toBe(201);
      const data = await res.json();
      privacyReqId = data.id;

      expect(data.request_type).toBe('DELETION');
      expect(data.status).toBe('RECEIVED');
      // subject_email_hash는 hiddenColumns이므로 응답에 미노출
      expect(data.subject_email_hash).toBeUndefined();
      // 이메일 원문은 DB에도, 응답에도 없어야 함
      expect(JSON.stringify(data)).not.toContain(rawEmail);
    });

    it('2. DB 팩트체크: DB에는 이메일 원문이 없고 해시만 저장됨', async () => {
      const qRes = await client.query(
        `SELECT request_type, subject_email_hash, status FROM app.privacy_request WHERE id = $1`,
        [privacyReqId]
      );
      expect(qRes.rows.length).toBe(1);
      expect(qRes.rows[0].subject_email_hash).toBe(emailHash);
      expect(qRes.rows[0].subject_email_hash).not.toContain(rawEmail);
    });

    it('3. 상태 전이 및 금지 전이 거부: RECEIVED -> IN_PROGRESS 가능, RECEIVED -> COMPLETED 거부', async () => {
      // 금지 전이 시도: RECEIVED -> COMPLETED
      const invalidReq = request('POST', `/api/v2/r/privacy-requests/${privacyReqId}/transition`,
        { from: 'RECEIVED', to: 'COMPLETED' });
      const invalidRes = await transitionResource(invalidReq, {
        params: Promise.resolve({ resource: 'privacy-requests', id: privacyReqId }),
      });
      expect(invalidRes.status).toBe(400);

      // 올바른 전이: RECEIVED -> IN_PROGRESS
      const validReq = request('POST', `/api/v2/r/privacy-requests/${privacyReqId}/transition`,
        { from: 'RECEIVED', to: 'IN_PROGRESS' });
      const validRes = await transitionResource(validReq, {
        params: Promise.resolve({ resource: 'privacy-requests', id: privacyReqId }),
      });
      expect(validRes.status).toBe(200);
      const data = await validRes.json();
      expect(data.status).toBe('IN_PROGRESS');
    });

    it('4. 테넌트 격리: 회사 B 요청은 회사 A에서 조회되지 않음 (404)', async () => {
      const req = request('GET', `/api/v2/r/privacy-requests/${companyBPrivacyId}`);
      const res = await getDetail(req, {
        params: Promise.resolve({ resource: 'privacy-requests', id: companyBPrivacyId }),
      });
      expect(res.status).toBe(404);
    });
  });

  describe('support-access 자원 테스트', () => {
    it('1. 생성 201: 고객이 지원팀 접속 허용 기록 생성', async () => {
      const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
      const body = {
        granted_by: env.seed.memberAId,
        expires_at: expiresAt,
        scope: 'READ_ONLY',
        reason: 'ERP 결제 오류 기술지원 원격 진단 허용',
      };

      const req = request('POST', '/api/v2/r/support-access', body);

      const res = await createResource(req, {
        params: Promise.resolve({ resource: 'support-access' }),
      });

      expect(res.status).toBe(201);
      const data = await res.json();
      supportAccessId = data.id;

      expect(data.granted_by).toBe(env.seed.memberAId);
      expect(data.scope).toBe('READ_ONLY');
      expect(data.status).toBe('ACTIVE');
    });

    it('2. 목록 200: 목록에서 생성된 지원 허용 기록 확인', async () => {
      const req = request('GET', '/api/v2/r/support-access');

      const res = await getList(req, {
        params: Promise.resolve({ resource: 'support-access' }),
      });

      expect(res.status).toBe(200);
      const data = await res.json();
      const target = data.rows.find((item: any) => item.id === supportAccessId);
      expect(target).toBeDefined();
      expect(target.scope).toBe('READ_ONLY');
      expect(target.status).toBe('ACTIVE');
    });

    it('3. 상태 전이: ACTIVE -> REVOKED 허용 철회', async () => {
      const req = request('POST', `/api/v2/r/support-access/${supportAccessId}/transition`,
        { from: 'ACTIVE', to: 'REVOKED' });

      const res = await transitionResource(req, {
        params: Promise.resolve({ resource: 'support-access', id: supportAccessId }),
      });

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.status).toBe('REVOKED');
    });
  });
});
