import { test, expect, request as pwRequest } from '@playwright/test';
import http from 'node:http';
import crypto from 'node:crypto';
import { execSync } from 'node:child_process';
import { Client } from 'pg';
import * as jose from 'jose';
import { setPool, closePool } from '../../../src/server/db/pool';
import { POST as docVersionRoute } from '../../../src/app/api/v2/groupware/documents/[id]/versions/route';
import { POST as calParticipantRoute } from '../../../src/app/api/v2/groupware/calendar/[id]/participants/route';
import { POST as rentActRoute } from '../../../src/app/api/v2/groupware/rental-contracts/[id]/act/route';
import { POST as rentBillRoute } from '../../../src/app/api/v2/groupware/rental-contracts/[id]/bill/route';
import { POST as rentDepRoute } from '../../../src/app/api/v2/groupware/rental-contracts/[id]/deposit/route';
import { POST as helpActRoute } from '../../../src/app/api/v2/groupware/helpdesk/[id]/act/route';
import { GET as assetsOverviewRoute } from '../../../src/app/api/v2/groupware/assets/overview/route';

const PORT = 3999;
let server: http.Server;
let testDbName: string;
let tokenA: string;
let coA: string;
let memberAId: string;
let docId: string;
let fileId: string;
let eventId: string;
let contractId: string;
let assetId: string;
let ticketId: string;

const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };

test.describe('E2E W4 G-Server: 실제 HTTP + Postgres 원장 수명주기 검증', () => {
  test.beforeAll(async () => {
    // 1. TSX를 통해 독립 PG 데이터베이스 생성 및 시드
    const initOut = execSync(
      `npx.cmd tsx -e "import { initR8Db } from './tests/pg/fixtures/pgr3_8_seed'; initR8Db().then(e => console.log(JSON.stringify({ testDbName: e.testDbName, coA: e.seed.companyAId, memberAId: e.seed.memberAId, userAId: e.seed.userAId, folder: e.ids.folder, itemId: e.seed.itemId, partyId: e.seed.partyId })))"`,
      { encoding: 'utf8', cwd: process.cwd() }
    );
    const env = JSON.parse(initOut.trim().split('\n').pop()!);
    testDbName = env.testDbName;
    coA = env.coA;
    memberAId = env.memberAId;

    // 2. 풀 및 인증 환경 설정
    setPool({ database: testDbName });
    const { publicKey, privateKey } = await jose.generateKeyPair('RS256');
    const pubPem = await jose.exportSPKI(publicKey);
    process.env.AUTH_PUBLIC_KEY_PEM = pubPem;
    process.env.SUPABASE_JWT_ISSUER = 'https://auth.cobil.test';
    process.env.SUPABASE_JWT_AUD = 'authenticated';
    tokenA = await new jose.SignJWT({ aal: 'aal2' })
      .setProtectedHeader({ alg: 'RS256' })
      .setSubject(env.userAId)
      .setAudience('authenticated')
      .setIssuer('https://auth.cobil.test')
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);

    docId = crypto.randomUUID();
    fileId = crypto.randomUUID();
    eventId = crypto.randomUUID();
    contractId = crypto.randomUUID();
    assetId = crypto.randomUUID();
    ticketId = crypto.randomUUID();

    const c = new Client({ ...adminConfig, database: testDbName });
    await c.connect();
    await c.query(
      `INSERT INTO app.doc_document (id, company_id, folder_id, document_no, title, current_version, status)
       VALUES ($1, $2, $3, 'DOC-E2E-001', '실제 HTTP E2E 문서', 1, 'ACTIVE')`,
      [docId, coA, env.folder]
    );
    await c.query(
      `INSERT INTO app.file_object (id, company_id, bucket, object_key, original_name, mime_type, size_bytes, status)
       VALUES ($1, $2, 'docs', 'e2e.pdf', 'e2e.pdf', 'application/pdf', 1024, 'AVAILABLE')`,
      [fileId, coA]
    );
    await c.query(
      `INSERT INTO app.calendar_event (id, company_id, organizer_id, title, starts_at, ends_at, visibility, status)
       VALUES ($1, $2, $3, 'E2E 전략회의', clock_timestamp() + interval '1 day', clock_timestamp() + interval '2 day', 'PUBLIC', 'TENTATIVE')`,
      [eventId, coA, memberAId]
    );
    await c.query(
      `INSERT INTO app.rental_asset (id, company_id, asset_no, item_id, status)
       VALUES ($1, $2, 'RA-E2E-01', $3, 'AVAILABLE')`,
      [assetId, coA, env.itemId]
    );
    await c.query(
      `INSERT INTO app.rental_contract (id, company_id, contract_no, party_id, rental_asset_id, starts_on, billing_cycle, periodic_amount_krw, status)
       VALUES ($1, $2, 'RC-E2E-01', $3, $4, '2026-03-01', 'MONTHLY', 300000, 'DRAFT')`,
      [contractId, coA, env.partyId, assetId]
    );
    await c.query(
      `INSERT INTO app.helpdesk_ticket (id, company_id, ticket_no, requester_id, subject, priority, status)
       VALUES ($1, $2, 'HT-E2E-01', $3, 'E2E 헬프데스크 문의', 'HIGH', 'OPEN')`,
      [ticketId, coA, memberAId]
    );
    await c.end();

    // 3. 실제 HTTP 서버 구동
    server = http.createServer(async (req, res) => {
      try {
        const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
        const rawBody = Buffer.concat(chunks);
        const headers = new Headers();
        for (const [k, v] of Object.entries(req.headers)) {
          if (Array.isArray(v)) for (const item of v) headers.append(k, item);
          else if (v !== undefined) headers.set(k, v);
        }
        const webReq = new Request(url.toString(), {
          method: req.method,
          headers,
          body: req.method !== 'GET' && req.method !== 'HEAD' && rawBody.length > 0 ? rawBody : undefined,
        });
        let webRes: Response;
        const p = url.pathname;
        const dM = p.match(/^\/api\/v2\/groupware\/documents\/([^/]+)\/versions$/);
        const cM = p.match(/^\/api\/v2\/groupware\/calendar\/([^/]+)\/participants$/);
        const rActM = p.match(/^\/api\/v2\/groupware\/rental-contracts\/([^/]+)\/act$/);
        const rBillM = p.match(/^\/api\/v2\/groupware\/rental-contracts\/([^/]+)\/bill$/);
        const rDepM = p.match(/^\/api\/v2\/groupware\/rental-contracts\/([^/]+)\/deposit$/);
        const hActM = p.match(/^\/api\/v2\/groupware\/helpdesk\/([^/]+)\/act$/);

        if (dM && req.method === 'POST') webRes = await docVersionRoute(webReq, { params: Promise.resolve({ id: dM[1] }) });
        else if (cM && req.method === 'POST') webRes = await calParticipantRoute(webReq, { params: Promise.resolve({ id: cM[1] }) });
        else if (rActM && req.method === 'POST') webRes = await rentActRoute(webReq, { params: Promise.resolve({ id: rActM[1] }) });
        else if (rBillM && req.method === 'POST') webRes = await rentBillRoute(webReq, { params: Promise.resolve({ id: rBillM[1] }) });
        else if (rDepM && req.method === 'POST') webRes = await rentDepRoute(webReq, { params: Promise.resolve({ id: rDepM[1] }) });
        else if (hActM && req.method === 'POST') webRes = await helpActRoute(webReq, { params: Promise.resolve({ id: hActM[1] }) });
        else if (p === '/api/v2/groupware/assets/overview' && req.method === 'GET') webRes = await assetsOverviewRoute(webReq);
        else webRes = new Response(JSON.stringify({ error: 'Not Found' }), { status: 404 });

        res.statusCode = webRes.status;
        webRes.headers.forEach((val, key) => res.setHeader(key, val));
        res.end(Buffer.from(await webRes.arrayBuffer()));
      } catch (err: any) {
        res.statusCode = 500;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ error: err.message }));
      }
    });

    await new Promise<void>((resolve) => server.listen(PORT, '127.0.0.1', () => resolve()));
  });

  test.afterAll(async () => {
    if (server) await new Promise<void>((resolve) => server.close(() => resolve()));
    await closePool();
    if (testDbName) {
      execSync(
        `npx.cmd tsx -e "import { cleanupR8Db } from './tests/pg/fixtures/pgr3_8_seed'; cleanupR8Db('${testDbName}')"`,
        { encoding: 'utf8', cwd: process.cwd() }
      );
    }
  });

  test('실제 HTTP 요청을 통한 W4 그룹웨어 종합 수명주기 및 DB 무결성 확인', async () => {
    const api = await pwRequest.newContext({
      baseURL: `http://127.0.0.1:${PORT}`,
      extraHTTPHeaders: {
        authorization: `Bearer ${tokenA}`,
        'x-company-id': coA,
        'content-type': 'application/json',
      },
    });

    // 1. 전자문서 버전 v2 추가
    const docRes = await api.post(`/api/v2/groupware/documents/${docId}/versions`, {
      data: { file_object_id: fileId, expected_version: 1, change_summary: 'E2E v2 업그레이드' },
      headers: { 'idempotency-key': crypto.randomUUID() },
    });
    expect(docRes.status()).toBe(201);
    const docData = await docRes.json();
    expect(docData.version_no).toBe(2);

    // 2. 일정 참석자 응답 (ACCEPTED)
    const calRes = await api.post(`/api/v2/groupware/calendar/${eventId}/participants`, {
      data: { member_id: memberAId, response: 'ACCEPTED' },
      headers: { 'idempotency-key': crypto.randomUUID() },
    });
    expect(calRes.status()).toBe(200);
    expect((await calRes.json()).response).toBe('ACCEPTED');

    // 3. 렌탈 계약 활성화 (자산 RENTED 상태 전환)
    const actRes = await api.post(`/api/v2/groupware/rental-contracts/${contractId}/act`, {
      data: { action: 'ACTIVATE' },
      headers: { 'idempotency-key': crypto.randomUUID() },
    });
    expect(actRes.status()).toBe(200);
    expect((await actRes.json()).status).toBe('ACTIVE');

    // 4. 렌탈 청구 일정 생성
    const billRes = await api.post(`/api/v2/groupware/rental-contracts/${contractId}/bill`, {
      data: { billing_date: '2026-03-31', amount_krw: 300000, idempotency_key: 'bill-e2e-01' },
      headers: { 'idempotency-key': crypto.randomUUID() },
    });
    expect(billRes.status()).toBe(201);
    expect((await billRes.json()).schedule.status).toBe('GENERATED');

    // 5. 렌탈 보증금 수납
    const depRes = await api.post(`/api/v2/groupware/rental-contracts/${contractId}/deposit`, {
      data: { event_type: 'RECEIPT', amount_krw: 500000, event_date: '2026-03-01' },
      headers: { 'idempotency-key': crypto.randomUUID() },
    });
    expect(depRes.status()).toBe(201);

    // 6. 렌탈 자산 반납 (자산 AVAILABLE 복귀)
    const returnRes = await api.post(`/api/v2/groupware/rental-contracts/${contractId}/act`, {
      data: { action: 'RETURN' },
      headers: { 'idempotency-key': crypto.randomUUID() },
    });
    expect(returnRes.status()).toBe(200);

    // 7. 자산 개요 조회
    const ovRes = await api.get('/api/v2/groupware/assets/overview');
    expect(ovRes.status()).toBe(200);
    const ov = await ovRes.json();
    expect(ov.assets.total).toBeGreaterThanOrEqual(1);

    // 8. 헬프데스크 티켓 배정 및 마감
    const assignRes = await api.post(`/api/v2/groupware/helpdesk/${ticketId}/act`, {
      data: { action: 'ASSIGN', assignee_id: memberAId },
      headers: { 'idempotency-key': crypto.randomUUID() },
    });
    expect(assignRes.status()).toBe(200);

    // 9. Postgres 원장에서 최종 상태 직접 검증
    const c = new Client({ ...adminConfig, database: testDbName });
    await c.connect();
    const docRow = await c.query('SELECT current_version FROM app.doc_document WHERE id = $1', [docId]);
    expect(docRow.rows[0].current_version).toBe(2);

    const assetRow = await c.query('SELECT status FROM app.rental_asset WHERE id = $1', [assetId]);
    expect(assetRow.rows[0].status).toBe('AVAILABLE');

    const contractRow = await c.query('SELECT status FROM app.rental_contract WHERE id = $1', [contractId]);
    expect(contractRow.rows[0].status).toBe('TERMINATED');
    await c.end();
  });
});
