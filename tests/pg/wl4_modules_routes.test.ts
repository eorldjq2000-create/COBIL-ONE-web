// tests/pg/wl4_modules_routes.test.ts
// PGR24-WL4 보정 (attempt 2): 실제 v2 라우트 연결, 대행 우회 차단, 멤버십 우선 검증, fail-open 방지 검증

import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest';
import { Client } from 'pg';
import * as jose from 'jose';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { setPool, closePool } from '../../src/server/db/pool';
import { initDefaultResources } from '../../src/server/resources';
import { seedTestData, SeedData } from './fixtures/seed';
import { POST as postJournal } from '../../src/app/api/v2/journal-entries/route';
import { POST as postSalesOrder } from '../../src/app/api/v2/sales-orders/route';
import { readCompanyModules } from '../../src/server/modules/readModules';
import { assertModuleEnabled } from '../../src/server/modules/checkModule';
import { defineRoute } from '../../src/server/http/defineRoute';

describe('PGR24-WL4 attempt 2 — v2 실제 라우트 연동 및 가드 무결성 검증', () => {
  const testDbName = `cobil_pgtest_wl4_rt_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  const appConfig = { host: '127.0.0.1', port: 5432, user: 'cobil_app', password: 'cobil_app_password' };

  let seed: SeedData;
  let adminClient: Client;
  let privateKey: jose.KeyLike;
  const testIssuer = 'https://auth.cobil.test';
  const testAudience = 'authenticated';

  let opUserId: string;
  let opToken: string;
  let activeSessionId: string;

  async function makeToken(userId: string, aal: 'aal1' | 'aal2' = 'aal1') {
    return await new jose.SignJWT({
      sub: userId,
      email: `${userId}@test.com`,
      aud: testAudience,
      role: 'authenticated',
      aal,
    })
      .setProtectedHeader({ alg: 'RS256' })
      .setIssuer(testIssuer)
      .setIssuedAt()
      .setExpirationTime('1h')
      .sign(privateKey);
  }

  beforeAll(async () => {
    const { publicKey, privateKey: privKey } = await jose.generateKeyPair('RS256');
    privateKey = privKey;
    process.env.AUTH_PUBLIC_KEY_PEM = await jose.exportSPKI(publicKey);
    process.env.SUPABASE_JWT_ISSUER = testIssuer;
    process.env.SUPABASE_JWT_AUD = testAudience;

    // 1. DB 초기화
    const rootAdmin = new Client({ ...adminConfig, database: 'postgres' });
    await rootAdmin.connect();
    await rootAdmin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await rootAdmin.query(`CREATE DATABASE ${testDbName}`);
    await rootAdmin.end();

    initDefaultResources();
    await migrate({ database: testDbName, pgConfig: adminConfig });

    adminClient = new Client({ ...adminConfig, database: testDbName });
    await adminClient.connect();
    seed = await seedTestData(adminClient);

    setPool({ ...appConfig, database: testDbName });

    // 2. 대리접속(impersonation) 세션 준비
    opUserId = crypto.randomUUID();
    const opId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.platform_operator (id, auth_user_id, display_name, status)
       VALUES ($1, $2, '테스트운영자', 'ACTIVE')`,
      [opId, opUserId]
    );

    const memRes = await adminClient.query(
      `SELECT id FROM app.membership WHERE company_id = $1 AND member_id = $2 LIMIT 1`,
      [seed.companyAId, seed.memberAId]
    );
    const membershipAId = memRes.rows[0].id;

    const approvalId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.impersonation_approval (
        id, company_id, requested_by, target_member_id, approval_code_hash, expires_at, status
      ) VALUES ($1, $2, $3, $4, $5, clock_timestamp() + interval '1 hour', 'APPROVED')`,
      [approvalId, seed.companyAId, seed.memberAId, membershipAId, Buffer.from('code-hash')]
    );

    activeSessionId = crypto.randomUUID();
    await adminClient.query(
      `INSERT INTO app.impersonation_session (
        id, company_id, approval_id, actor_id, target_member_id, starts_at, expires_at, banner_text, status
      ) VALUES ($1, $2, $3, $4, $5, clock_timestamp(), clock_timestamp() + interval '1 hour', '대리접속', 'ACTIVE')`,
      [activeSessionId, seed.companyAId, approvalId, opId, membershipAId]
    );

    opToken = await makeToken(opUserId, 'aal2');
  });

  afterAll(async () => {
    await adminClient?.end().catch(() => {});
    await closePool().catch(() => {});

    const rootAdmin = new Client({ ...adminConfig, database: 'postgres' });
    await rootAdmin.connect();
    await rootAdmin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`).catch(() => {});
    await rootAdmin.end().catch(() => {});
  });

  describe('1. 실제 v2 라우트 연결 검증 (F 재무 & S 영업)', () => {
    it('(a) POST /api/v2/journal-entries: F 모듈 꺼짐 시 403 MODULE_DISABLED 및 DB 쓰기 0', async () => {
      // 회사A에서 F(회계) 비활성화
      await adminClient.query(`SELECT app.set_company_feature_module($1, 'F', false)`, [seed.companyAId]);
      try {
        const countBeforeRes = await adminClient.query(
          `SELECT count(*)::int AS cnt FROM app.journal_entry WHERE company_id = $1`,
          [seed.companyAId]
        );
        const countBefore = countBeforeRes.rows[0].cnt;

        const token = await makeToken(seed.userAId);
        const req = new Request('http://localhost/api/v2/journal-entries', {
          method: 'POST',
          headers: {
            authorization: `Bearer ${token}`,
            'x-company-id': seed.companyAId,
            'x-branch-id': seed.branchAId,
            'idempotency-key': crypto.randomUUID(),
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            header: {
              posting_date: '2026-11-09',
              description: '테스트 전표',
            },
            lines: [
              { account_id: seed.arAccountId, base_debit_amount: '1000', base_credit_amount: '0' },
              { account_id: seed.revAccountId, base_debit_amount: '0', base_credit_amount: '1000' },
            ],
          }),
        });

        const res = await postJournal(req);
        expect(res.status).toBe(403);
        const json = await res.json();
        expect(json.error.code).toBe('MODULE_DISABLED');

        // DB 쓰기 0건 확인
        const countAfterRes = await adminClient.query(
          `SELECT count(*)::int AS cnt FROM app.journal_entry WHERE company_id = $1`,
          [seed.companyAId]
        );
        expect(countAfterRes.rows[0].cnt).toBe(countBefore);
      } finally {
        await adminClient.query(`DELETE FROM app.company_feature_module WHERE company_id = $1`, [seed.companyAId]);
      }
    });

    it('(b) POST /api/v2/sales-orders: S 모듈 꺼짐 시 403 MODULE_DISABLED 및 DB 쓰기 0', async () => {
      // 회사A에서 S(영업) 비활성화
      await adminClient.query(`SELECT app.set_company_feature_module($1, 'S', false)`, [seed.companyAId]);
      try {
        const countBeforeRes = await adminClient.query(
          `SELECT count(*)::int AS cnt FROM app.sales_order WHERE company_id = $1`,
          [seed.companyAId]
        );
        const countBefore = countBeforeRes.rows[0].cnt;

        const token = await makeToken(seed.userAId);
        const req = new Request('http://localhost/api/v2/sales-orders', {
          method: 'POST',
          headers: {
            authorization: `Bearer ${token}`,
            'x-company-id': seed.companyAId,
            'x-branch-id': seed.branchAId,
            'idempotency-key': crypto.randomUUID(),
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            party_id: seed.partyId,
            order_date: '2026-11-09',
            lines: [
              { item_id: seed.itemId, quantity: 1, unit_price: 5000 },
            ],
          }),
        });

        const res = await postSalesOrder(req);
        expect(res.status).toBe(403);
        const json = await res.json();
        expect(json.error.code).toBe('MODULE_DISABLED');

        // DB 쓰기 0건 확인
        const countAfterRes = await adminClient.query(
          `SELECT count(*)::int AS cnt FROM app.sales_order WHERE company_id = $1`,
          [seed.companyAId]
        );
        expect(countAfterRes.rows[0].cnt).toBe(countBefore);
      } finally {
        await adminClient.query(`DELETE FROM app.company_feature_module WHERE company_id = $1`, [seed.companyAId]);
      }
    });
  });

  describe('2. fail-open 제거 검증 (오류 시 503 및 예외 throw)', () => {
    it('(a) readCompanyModules: 42P01(테이블 없음) 외의 DB 에러 발생 시 예외를 상위로 throw한다', async () => {
      // client.query가 42P01이 아닌 에러를 던지는 목 클라이언트
      const faultyClient = {
        query: async () => {
          const err: any = new Error('connection lost or query failure');
          err.code = '08006'; // Connection failure code
          throw err;
        },
      } as any;

      await expect(readCompanyModules(faultyClient, seed.companyAId)).rejects.toThrow('connection lost');
    });

    it('(b) assertModuleEnabled: DB 오류 시 503 MODULE_CHECK_FAILED HttpError 발생', async () => {
      const faultyClient = {
        query: async () => {
          const err: any = new Error('db crashed');
          err.code = '57P01'; // admin shutdown
          throw err;
        },
      } as any;

      await expect(assertModuleEnabled(faultyClient, seed.companyAId, 'F')).rejects.toMatchObject({
        status: 503,
        code: 'MODULE_CHECK_FAILED',
      });
    });

    it('(c) defineRoute: 모듈 확인 불가(503) 시 요청이 차단되고 DB 쓰기 0', async () => {
      let executed = false;
      const countBeforeRes = await adminClient.query(
        `SELECT count(*)::int AS cnt FROM app.journal_entry WHERE company_id = $1`,
        [seed.companyAId]
      );
      const countBefore = countBeforeRes.rows[0].cnt;

      const failingRoute = defineRoute({
        method: 'POST',
        module: 'NON_EXISTENT_FAILING',
        handler: async (ctx) => {
          executed = true;
          await ctx.client.query(
            `INSERT INTO app.journal_entry (company_id, tax_unit_id, branch_id, entry_number, entry_date, status, created_by)
             VALUES ($1, $2, $3, 'JE-FAIL', CURRENT_DATE, 'DRAFT', $4)`,
            [ctx.companyId, seed.taxUnitAId, ctx.branchId, ctx.memberId]
          );
          return { ok: true };
        },
      });

      // assertModuleEnabled를 목킹하여 503 발생 유도
      const checkModule = await import('../../src/server/modules/checkModule');
      const spy = vi.spyOn(checkModule, 'assertModuleEnabled').mockRejectedValueOnce(
        new (await import('../../src/server/http/errors')).HttpError(503, 'MODULE_CHECK_FAILED', '모듈 상태를 확인할 수 없습니다')
      );

      const token = await makeToken(seed.userAId);
      const req = new Request('http://localhost/api/v2/test/module-error', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'x-company-id': seed.companyAId,
          'x-branch-id': seed.branchAId,
          'idempotency-key': crypto.randomUUID(),
          'content-type': 'application/json',
        },
        body: JSON.stringify({ data: 1 }),
      });

      const res = await failingRoute(req);
      expect(res.status).toBe(503);
      const body = await res.json();
      expect(body.error.code).toBe('MODULE_CHECK_FAILED');
      expect(executed).toBe(false);

      // DB 쓰기 0건 확인
      const countAfterRes = await adminClient.query(
        `SELECT count(*)::int AS cnt FROM app.journal_entry WHERE company_id = $1`,
        [seed.companyAId]
      );
      expect(countAfterRes.rows[0].cnt).toBe(countBefore);
      spy.mockRestore();
    });
  });

  describe('3. 대행(impersonation) 세션 우회 차단 검증', () => {
    it('꺼진 모듈 라우트를 대행 세션으로 호출 시 403 MODULE_DISABLED 반환 및 DB 쓰기 0', async () => {
      // 회사A에서 I(재고) 비활성화
      await adminClient.query(`SELECT app.set_company_feature_module($1, 'I', false)`, [seed.companyAId]);
      try {
        let handlerRan = false;
        const testReadOnlyRoute = defineRoute({
          method: 'GET',
          module: 'I',
          readOnly: true,
          resourceType: 'item',
          handler: async () => {
            handlerRan = true;
            return { items: [] };
          },
        });

        const req = new Request('http://localhost/api/v2/inventory/read', {
          method: 'GET',
          headers: {
            authorization: `Bearer ${opToken}`,
            'x-company-id': seed.companyAId,
            'x-branch-id': seed.branchAId,
            'x-impersonation-session': activeSessionId,
          },
        });

        const res = await testReadOnlyRoute(req);
        expect(res.status).toBe(403);
        const json = await res.json();
        expect(json.error.code).toBe('MODULE_DISABLED');
        expect(handlerRan).toBe(false);
      } finally {
        await adminClient.query(`DELETE FROM app.company_feature_module WHERE company_id = $1`, [seed.companyAId]);
      }
    });
  });

  describe('4. 순서 검증: 멤버십 확인이 모듈 검사보다 선행 (비회원 정보 누출 방지)', () => {
    it('다른 회사 ID + 꺼진 모듈: MODULE_DISABLED가 아니라 멤버십 오류(403 FORBIDDEN)가 먼저 반환된다', async () => {
      // 회사B에서 F(회계) 비활성화
      await adminClient.query(`SELECT app.set_company_feature_module($1, 'F', false)`, [seed.companyBId]);
      try {
        // userA(회사A 소속)가 회사B ID를 헤더에 넣고 호출
        const tokenA = await makeToken(seed.userAId);
        const req = new Request('http://localhost/api/v2/journal-entries', {
          method: 'POST',
          headers: {
            authorization: `Bearer ${tokenA}`,
            'x-company-id': seed.companyBId, // userA는 회사B의 멤버가 아님!
            'idempotency-key': crypto.randomUUID(),
            'content-type': 'application/json',
          },
          body: JSON.stringify({
            header: { posting_date: '2026-11-09', description: '비인가 시도' },
            lines: [
              { account_id: seed.arAccountId, base_debit_amount: '100', base_credit_amount: '0' },
              { account_id: seed.revAccountId, base_debit_amount: '0', base_credit_amount: '100' },
            ],
          }),
        });

        const res = await postJournal(req);
        // 모듈 상태인 MODULE_DISABLED가 아니라 멤버십 권한 오류인 FORBIDDEN이 반환되어야 함 (비회원 모듈 상태 비노출)
        expect(res.status).toBe(403);
        const json = await res.json();
        expect(json.error.code).toBe('FORBIDDEN');
        expect(json.error.code).not.toBe('MODULE_DISABLED');
      } finally {
        await adminClient.query(`DELETE FROM app.company_feature_module WHERE company_id = $1`, [seed.companyBId]);
      }
    });
  });
});
