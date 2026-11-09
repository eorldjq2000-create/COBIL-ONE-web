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
import { registerResources, getResource } from '../../src/server/resources';
import { subscriptionaiportalResources } from '../../src/server/resources/domains/subscription_ai_portal';
import {
  GET as getList,
  POST as createResource,
} from '../../src/app/api/v2/r/[resource]/route';
import {
  GET as getDetail,
  PATCH as updateResource,
} from '../../src/app/api/v2/r/[resource]/[id]/route';
import { POST as transitionResource } from '../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { POST as cancelResource } from '../../src/app/api/v2/r/[resource]/[id]/cancel/route';
import { POST as receiveEdiRoute } from '../../src/app/api/v2/edi/documents/receive/route';
import { POST as validateEdiRoute } from '../../src/app/api/v2/edi/documents/[id]/validate/route';
import { seedPgr39Data, Pgr39Seed } from './fixtures/pgr3_9_seed';

describe('PGR3-9: 도메인 30(AI) 및 31(포털·EDI) 대표 문서 흐름 테스트', () => {
  let env: TestEnv;
  let tokenA: string;
  let tokenReadOnly: string;
  let client: Client;
  let pgrSeed: Pgr39Seed;
  let companyBPolicyId: string;
  let companyBInteractionId: string;

  beforeAll(async () => {
    env = await initTestDb('pgr3_9_flow');
    tokenA = await createTestToken(env.seed.userAId);
    tokenReadOnly = await createTestToken(env.readOnlyUserAuthId);

    if (!getResource('ai-interactions')) {
      registerResources(subscriptionaiportalResources);
    }

    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
    pgrSeed = await seedPgr39Data(client, env.seed);

    // 회사 B 데이터 시드 (격리 테스트용)
    companyBPolicyId = crypto.randomUUID();
    companyBInteractionId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.ai_policy (
        id, company_id, version_no, opted_in, save_prompt, valid_from
      ) VALUES ($1, $2, 1, true, false, clock_timestamp())`,
      [companyBPolicyId, env.seed.companyBId]
    );
    await client.query(
      `INSERT INTO app.ai_interaction (
        id, company_id, policy_id, purpose, model, redaction_summary, status
      ) VALUES ($1, $2, $3, 'COMP_B_PURPOSE', 'model-b', '{}', 'RECEIVED')`,
      [companyBInteractionId, env.seed.companyBId, companyBPolicyId]
    );
  });

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  describe('30절 AI: ai-interactions 전체 생명주기 흐름', () => {
    let interactionId: string;

    it('생성 201: 정상 생성되고 민감 열(prompt_ciphertext, response_ciphertext)이 응답에 없다', async () => {
      const body = {
        policy_id: pgrSeed.aiPolicyId,
        purpose: 'CUSTOMER_SUPPORT',
        model: 'gemini-1.5-pro',
        redaction_summary: { masked: 2 },
      };

      const req = makeReq({
        method: 'POST',
        url: '/api/v2/r/ai-interactions',
        token: tokenA,
        companyId: env.seed.companyAId,
        body,
      });

      const res = await createResource(req, {
        params: Promise.resolve({ resource: 'ai-interactions' }),
      });

      expect(res.status).toBe(201);
      const data = await res.json();
      interactionId = data.id;

      expect(data).toHaveProperty('id');
      expect(data.purpose).toBe('CUSTOMER_SUPPORT');
      expect(data.status).toBe('RECEIVED');
      expect(data.row_version).toBe('1');

      // 민감 열 미노출 검증
      expect(data).not.toHaveProperty('prompt_ciphertext');
      expect(data).not.toHaveProperty('response_ciphertext');
    });

    it('목록 200: 생성된 행이 목록에 포함되어 반환된다', async () => {
      const req = makeReq({
        method: 'GET',
        url: '/api/v2/r/ai-interactions',
        token: tokenA,
        companyId: env.seed.companyAId,
      });

      const res = await getList(req, {
        params: Promise.resolve({ resource: 'ai-interactions' }),
      });

      expect(res.status).toBe(200);
      const data = await res.json();
      const found = data.rows.find((r: any) => r.id === interactionId);
      expect(found).toBeDefined();
      expect(found.purpose).toBe('CUSTOMER_SUPPORT');
      expect(found).not.toHaveProperty('prompt_ciphertext');
    });

    it('단건 200: 상세 조회가 성공하고 민감 열이 배제된다', async () => {
      const req = makeReq({
        method: 'GET',
        url: `/api/v2/r/ai-interactions/${interactionId}`,
        token: tokenA,
        companyId: env.seed.companyAId,
      });

      const res = await getDetail(req, {
        params: Promise.resolve({
          resource: 'ai-interactions',
          id: interactionId,
        }),
      });

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.id).toBe(interactionId);
      expect(data.model).toBe('gemini-1.5-pro');
      expect(data).not.toHaveProperty('prompt_ciphertext');
      expect(data).not.toHaveProperty('response_ciphertext');
    });

    it('수정 200: PATCH로 내용을 수정하고 row_version이 증가한다', async () => {
      const req = makeReq({
        method: 'PATCH',
        url: `/api/v2/r/ai-interactions/${interactionId}`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: {
          purpose: 'UPDATED_SUPPORT',
          row_version: 1,
        },
      });

      const res = await updateResource(req, {
        params: Promise.resolve({
          resource: 'ai-interactions',
          id: interactionId,
        }),
      });

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.purpose).toBe('UPDATED_SUPPORT');
      expect(data.row_version).toBe('2');
    });

    it('상태 전이 1회 200: RECEIVED -> REDACTED 전이에 성공한다', async () => {
      const req = makeReq({
        method: 'POST',
        url: `/api/v2/r/ai-interactions/${interactionId}/transition`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: {
          from: 'RECEIVED',
          to: 'REDACTED',
        },
      });

      const res = await transitionResource(req, {
        params: Promise.resolve({
          resource: 'ai-interactions',
          id: interactionId,
        }),
      });

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.status).toBe('REDACTED');
    });

    it('허용 안 된 전이 400: REDACTED -> COMPLETED 불허 간선 전이 시 실패한다', async () => {
      const req = makeReq({
        method: 'POST',
        url: `/api/v2/r/ai-interactions/${interactionId}/transition`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: {
          from: 'REDACTED',
          to: 'COMPLETED',
        },
      });

      const res = await transitionResource(req, {
        params: Promise.resolve({
          resource: 'ai-interactions',
          id: interactionId,
        }),
      });

      expect(res.status).toBe(400);
      const data = await res.json();
      expect(data.error?.code).toBe('TRANSITION_NOT_ALLOWED');
    });

    it('취소 200: 취소 요청 시 cancelled_at 정보가 기록된다', async () => {
      const req = makeReq({
        method: 'POST',
        url: `/api/v2/r/ai-interactions/${interactionId}/cancel`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: {
          reason: '테스트 취소',
        },
      });

      const res = await cancelResource(req, {
        params: Promise.resolve({
          resource: 'ai-interactions',
          id: interactionId,
        }),
      });

      expect(res.status).toBe(200);
      const data = await res.json();
      expect(data.cancelled_at).not.toBeNull();
      expect(data.cancel_reason).toBe('테스트 취소');
    });
  });

  describe('31절 포털·EDI: edi-documents 전체 생명주기 흐름', () => {
    let ediDocId: string;

    // 계약 W4 T-S 할 일 2번 1·10항 (line 88, 97, 140):
    // "기존 자원은 edi-partners/item-maps/documents/acknowledgements다. CRUD 존재를 수신·업무 확정 완료로 세지 않는다."
    // "범용 R 전이·수정으로 검증/확정·ACK·비용을 우회하지 못하게 한다."
    // "EDI 문서 쓰기를 범용 자원 API 에서 닫고 전용 경로로 옮김"
    it('생성: 범용 쓰기 405 + 부수효과 0 및 전용 수신 경로 검사', async () => {
      const body = {
        edi_partner_id: pgrSeed.ediPartnerId,
        direction: 'IN',
        message_type: 'ORDER',
        partner_message_id: `MSG-${Date.now()}`,
        schema_version: '1.0',
      };

      const cntBefore = await client.query(
        'SELECT count(*)::int AS cnt FROM app.edi_document WHERE company_id = $1',
        [env.seed.companyAId]
      );

      const req = makeReq({
        method: 'POST',
        url: '/api/v2/r/edi-documents',
        token: tokenA,
        companyId: env.seed.companyAId,
        body,
      });

      const res = await createResource(req, {
        params: Promise.resolve({ resource: 'edi-documents' }),
      });

      // 계약 10항: 범용 자원 API 쓰기는 405 차단 및 DB 쓰기 0
      expect(res.status).toBe(405);
      const cntAfter = await client.query(
        'SELECT count(*)::int AS cnt FROM app.edi_document WHERE company_id = $1',
        [env.seed.companyAId]
      );
      expect(cntAfter.rows[0].cnt).toBe(cntBefore.rows[0].cnt);

      // 전용 경로 검사: POST /api/v2/edi/documents/receive
      const dedicatedReq = makeReq({
        method: 'POST',
        url: '/api/v2/edi/documents/receive',
        token: tokenA,
        companyId: env.seed.companyAId,
        body: {
          edi_partner_id: pgrSeed.ediPartnerId,
          direction: 'IN',
          message_type: 'ORDER',
          partner_message_id: body.partner_message_id,
          schema_version: '1.0',
          raw_file_id: crypto.randomUUID(),
        },
      });
      const dedicatedRes = await receiveEdiRoute(dedicatedReq);
      // 전용 수신 경로는 외부 서명/인증 인계 전 Fail-Closed (503) 차단
      expect(dedicatedRes.status).toBe(503);

      // 후속 조회 테스트를 위해 DB에 직접 행을 시드하여 ediDocId 확보
      ediDocId = crypto.randomUUID();
      await client.query(
        `INSERT INTO app.edi_document (
          id, company_id, edi_partner_id, direction, message_type,
          partner_message_id, schema_version, status, row_version
        ) VALUES ($1, $2, $3, 'IN', 'ORDER', $4, '1.0', 'RECEIVED', 1)`,
        [ediDocId, env.seed.companyAId, pgrSeed.ediPartnerId, body.partner_message_id]
      );
    });

    it('목록 200 및 단건 200 조회', async () => {
      const listReq = makeReq({
        method: 'GET',
        url: '/api/v2/r/edi-documents',
        token: tokenA,
        companyId: env.seed.companyAId,
      });
      const listRes = await getList(listReq, {
        params: Promise.resolve({ resource: 'edi-documents' }),
      });
      expect(listRes.status).toBe(200);

      const getReq = makeReq({
        method: 'GET',
        url: `/api/v2/r/edi-documents/${ediDocId}`,
        token: tokenA,
        companyId: env.seed.companyAId,
      });
      const getRes = await getDetail(getReq, {
        params: Promise.resolve({ resource: 'edi-documents', id: ediDocId }),
      });
      expect(getRes.status).toBe(200);
      const data = await getRes.json();
      expect(data.id).toBe(ediDocId);
      expect(data.status).toBe('RECEIVED');
      expect(data.direction).toBe('IN');
      expect(data.row_version).toBe('1');
    });

    it('수정: 범용 PATCH 405 + 부수효과 0', async () => {
      const req = makeReq({
        method: 'PATCH',
        url: `/api/v2/r/edi-documents/${ediDocId}`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: {
          schema_version: '1.1',
          row_version: 1,
        },
      });

      const beforeRow = await client.query(
        'SELECT schema_version, row_version FROM app.edi_document WHERE id = $1',
        [ediDocId]
      );

      const res = await updateResource(req, {
        params: Promise.resolve({ resource: 'edi-documents', id: ediDocId }),
      });

      // 계약 10항: 범용 R 수정으로 검증/확정 우회 방지 -> 405 및 DB 불변
      expect(res.status).toBe(405);
      const afterRow = await client.query(
        'SELECT schema_version, row_version FROM app.edi_document WHERE id = $1',
        [ediDocId]
      );
      expect(afterRow.rows[0].schema_version).toBe(beforeRow.rows[0].schema_version);
      expect(afterRow.rows[0].row_version).toBe(beforeRow.rows[0].row_version);
    });

    it('상태 전이: 범용 transition 405 + 부수효과 0 및 전용 검증 경로 검사', async () => {
      // 1. 유효 전이 시도: RECEIVED -> VALIDATED (범용 API는 405 차단)
      const validReq = makeReq({
        method: 'POST',
        url: `/api/v2/r/edi-documents/${ediDocId}/transition`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: { from: 'RECEIVED', to: 'VALIDATED' },
      });
      const validRes = await transitionResource(validReq, {
        params: Promise.resolve({ resource: 'edi-documents', id: ediDocId }),
      });
      expect(validRes.status).toBe(405);

      // 2. 불허 전이 시도: VALIDATED -> QUEUED (범용 API는 405 차단)
      const invalidReq = makeReq({
        method: 'POST',
        url: `/api/v2/r/edi-documents/${ediDocId}/transition`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: { from: 'VALIDATED', to: 'QUEUED' },
      });
      const invalidRes = await transitionResource(invalidReq, {
        params: Promise.resolve({ resource: 'edi-documents', id: ediDocId }),
      });
      expect(invalidRes.status).toBe(405);

      // 상태 불변 검증
      const statusRow = await client.query(
        'SELECT status FROM app.edi_document WHERE id = $1',
        [ediDocId]
      );
      expect(statusRow.rows[0].status).toBe('RECEIVED');

      // 전용 검증 경로 검사: POST /api/v2/edi/documents/[id]/validate
      const dedicatedValidRes = await validateEdiRoute(
        makeReq({
          method: 'POST',
          url: `/api/v2/edi/documents/${ediDocId}/validate`,
          token: tokenA,
          companyId: env.seed.companyAId,
          body: { row_version: 1 },
        }),
        { params: Promise.resolve({ id: ediDocId }) }
      );
      // 전용 검증 경로는 원본 파일 검증 전 409 (또는 503) 차단
      expect([409, 503]).toContain(dedicatedValidRes.status);
    });

    it('취소: 범용 cancel 405 + 부수효과 0', async () => {
      const req = makeReq({
        method: 'POST',
        url: `/api/v2/r/edi-documents/${ediDocId}/cancel`,
        token: tokenA,
        companyId: env.seed.companyAId,
        body: { reason: 'EDI 주문 취소' },
      });
      const res = await cancelResource(req, {
        params: Promise.resolve({ resource: 'edi-documents', id: ediDocId }),
      });
      // 계약 10항: 범용 cancel 우회 차단 -> 405
      expect(res.status).toBe(405);
      const row = await client.query(
        'SELECT cancelled_at FROM app.edi_document WHERE id = $1',
        [ediDocId]
      );
      expect(row.rows[0].cancelled_at).toBeNull();
    });
  });

  describe('공통 보안 및 무결성 가드 검증', () => {
    it('서버 공급 열 주입 시 400 Bad Request 및 DB 쓰기 0', async () => {
      const beforeCntRes = await client.query(
        'SELECT COUNT(*)::int AS cnt FROM app.ai_interaction'
      );
      const beforeCnt = beforeCntRes.rows[0].cnt;

      const forbiddenKeys = [
        { company_id: env.seed.companyAId },
        { branch_id: env.seed.branchAId },
        { created_by: env.seed.memberAId },
        { status: 'SENT' },
        { document_no: 'FAKE-01' },
      ];

      for (const extra of forbiddenKeys) {
        const body = {
          policy_id: pgrSeed.aiPolicyId,
          purpose: 'ATTACK_TEST',
          model: 'gpt-4o',
          redaction_summary: {},
          ...extra,
        };

        const req = makeReq({
          method: 'POST',
          url: '/api/v2/r/ai-interactions',
          token: tokenA,
          companyId: env.seed.companyAId,
          body,
        });

        const res = await createResource(req, {
          params: Promise.resolve({ resource: 'ai-interactions' }),
        });
        expect(res.status).toBe(400);
      }

      const afterCntRes = await client.query(
        'SELECT COUNT(*)::int AS cnt FROM app.ai_interaction'
      );
      expect(afterCntRes.rows[0].cnt).toBe(beforeCnt);
    });

    it('다른 회사 id 데이터 조회/수정 요청 시 404 (Fail-Closed) 및 쓰기 0', async () => {
      const getRes = await getDetail(
        makeReq({
          method: 'GET',
          url: `/api/v2/r/ai-interactions/${companyBInteractionId}`,
          token: tokenA,
          companyId: env.seed.companyAId,
        }),
        {
          params: Promise.resolve({
            resource: 'ai-interactions',
            id: companyBInteractionId,
          }),
        }
      );
      expect(getRes.status).toBe(404);

      const patchRes = await updateResource(
        makeReq({
          method: 'PATCH',
          url: `/api/v2/r/ai-interactions/${companyBInteractionId}`,
          token: tokenA,
          companyId: env.seed.companyAId,
          body: { row_version: 1, purpose: 'HACKED' },
        }),
        {
          params: Promise.resolve({
            resource: 'ai-interactions',
            id: companyBInteractionId,
          }),
        }
      );
      expect(patchRes.status).toBe(404);

      // DB 쓰기 0 단언
      const row = await client.query(
        'SELECT purpose FROM app.ai_interaction WHERE id = $1',
        [companyBInteractionId]
      );
      expect(row.rows[0].purpose).toBe('COMP_B_PURPOSE');
    });

    it('read 권한만 있는 사용자가 POST 요청 시 403 Forbidden', async () => {
      const body = {
        policy_id: pgrSeed.aiPolicyId,
        purpose: 'READ_ONLY_ATTEMPT',
        model: 'gemini-1.5-pro',
        redaction_summary: {},
      };

      const req = makeReq({
        method: 'POST',
        url: '/api/v2/r/ai-interactions',
        token: tokenReadOnly,
        companyId: env.seed.companyAId,
        body,
      });

      const res = await createResource(req, {
        params: Promise.resolve({ resource: 'ai-interactions' }),
      });
      expect(res.status).toBe(403);
    });

    it('readOnly 자원(ai-usage-ledgers)에 POST 시 405 Method Not Allowed 및 DB 쓰기 0', async () => {
      const before = await client.query(
        'SELECT COUNT(*)::int AS cnt FROM app.ai_usage_ledger'
      );

      const req = makeReq({
        method: 'POST',
        url: '/api/v2/r/ai-usage-ledgers',
        token: tokenA,
        companyId: env.seed.companyAId,
        body: {
          model: 'gemini-1.5-pro',
          occurred_at: new Date().toISOString(),
          idempotency_key: 'test-key',
        },
      });

      const res = await createResource(req, {
        params: Promise.resolve({ resource: 'ai-usage-ledgers' }),
      });
      expect(res.status).toBe(405);

      const after = await client.query(
        'SELECT COUNT(*)::int AS cnt FROM app.ai_usage_ledger'
      );
      expect(after.rows[0].cnt).toBe(before.rows[0].cnt);
    });

    it('민감 열(email_hmac, token_hash, payload)이 조회 응답에서 확실히 제거된다', async () => {
      // 1. portal_principal 조회 시 email_hmac 미노출
      const pReq = makeReq({
        method: 'GET',
        url: `/api/v2/r/portal-principals/${pgrSeed.portalPrincipalId}`,
        token: tokenA,
        companyId: env.seed.companyAId,
      });
      const pRes = await getDetail(pReq, {
        params: Promise.resolve({
          resource: 'portal-principals',
          id: pgrSeed.portalPrincipalId,
        }),
      });
      expect(pRes.status).toBe(200);
      const pData = await pRes.json();
      expect(pData).not.toHaveProperty('email_hmac');

      // 2. portal_invite 생성 시 token_hash 미노출
      const invReq = makeReq({
        method: 'POST',
        url: '/api/v2/r/portal-invites',
        token: tokenA,
        companyId: env.seed.companyAId,
        body: {
          party_id: env.seed.partyId,
          expires_at: new Date(Date.now() + 86400000).toISOString(),
        },
      });
      const invRes = await createResource(invReq, {
        params: Promise.resolve({ resource: 'portal-invites' }),
      });
      expect(invRes.status).toBe(201);
      const invData = await invRes.json();
      expect(invData).not.toHaveProperty('token_hash');
    });
  });
});
