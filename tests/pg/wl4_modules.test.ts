// tests/pg/wl4_modules.test.ts
// PGR24-WL4: W4 묶음 단위 회사별 기능 모듈 온오프 플래그 및 3중 격리 검증

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import * as jose from 'jose';
import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './fixtures/seed';
import { setPool, closePool } from '../../src/server/db/pool';
import { initDefaultResources } from '../../src/server/resources';
import { defineRoute } from '../../src/server/http/defineRoute';
import { GET as getMeFlags } from '../../src/app/api/v2/me/flags/route';
import { readFeatureFlags } from '../../src/server/auth/readFeatureFlags';
import { readCompanyModules } from '../../src/server/modules/readModules';
import { ALL_W4_MODULE_IDS } from '../../src/server/modules/catalog';

describe('PGR24-WL4 — 회사별 기능 모듈 온오프 플래그 체계', () => {
  const testDbName = `cobil_pgtest_wl4_${crypto.randomBytes(4).toString('hex')}`;
  const adminConfig = { host: '127.0.0.1', port: 5432, user: 'postgres' };
  const appConfig = { host: '127.0.0.1', port: 5432, user: 'cobil_app', password: 'cobil_app_password' };

  let seed: SeedData;
  let adminClient: Client;
  let cobilClient: Client;
  let prevGrantAll: string | undefined;

  let publicKeyPem: string;
  let privateKey: jose.KeyLike;
  const testIssuer = 'https://auth.cobil.test';
  const testAudience = 'authenticated';

  async function makeBearerToken(userId: string) {
    return await new jose.SignJWT({
      sub: userId,
      email: `${userId}@test.com`,
      aud: testAudience,
      role: 'authenticated',
      aal: 'aal1',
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
    publicKeyPem = await jose.exportSPKI(publicKey);

    process.env.AUTH_PUBLIC_KEY_PEM = publicKeyPem;
    process.env.SUPABASE_JWT_ISSUER = testIssuer;
    process.env.SUPABASE_JWT_AUD = testAudience;

    // 1. 테스트 DB 생성 및 0037 마이그레이션 적용
    const rootAdmin = new Client({ ...adminConfig, database: 'postgres' });
    await rootAdmin.connect();
    await rootAdmin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`);
    await rootAdmin.query(`CREATE DATABASE ${testDbName}`);
    await rootAdmin.end();

    initDefaultResources();
    setPool({ database: testDbName });

    prevGrantAll = process.env.COBIL_TEST_GRANT_ALL_MODULES;
    delete process.env.COBIL_TEST_GRANT_ALL_MODULES;
    await migrate({ database: testDbName, pgConfig: adminConfig });

    // 2. 시드 데이터 생성
    adminClient = new Client({ ...adminConfig, database: testDbName });
    await adminClient.connect();
    seed = await seedTestData(adminClient);

    // 3. cobil_app 클라이언트 연결
    cobilClient = new Client({ ...appConfig, database: testDbName });
    await cobilClient.connect();
  });

  afterAll(async () => {
    if (prevGrantAll !== undefined) process.env.COBIL_TEST_GRANT_ALL_MODULES = prevGrantAll;
    await cobilClient?.end().catch(() => {});
    await adminClient?.end().catch(() => {});
    await closePool().catch(() => {});

    const rootAdmin = new Client({ ...adminConfig, database: 'postgres' });
    await rootAdmin.connect();
    await rootAdmin.query(`DROP DATABASE IF EXISTS ${testDbName} WITH (FORCE)`).catch(() => {});
    await rootAdmin.end().catch(() => {});
  });

  describe('1. DB 계층 보안 및 RLS 권한 검증', () => {
    it('(a) cobil_app 은 app.company_feature_module 테이블에 직접 INSERT 불가 (42501 거부)', async () => {
      await expect(
        cobilClient.query(
          `INSERT INTO app.company_feature_module (company_id, module_id, enabled) VALUES ($1, 'F', false)`,
          [seed.companyAId]
        )
      ).rejects.toMatchObject({ code: '42501' });
    });

    it('(b) cobil_app 은 app.company_feature_module 테이블에 직접 UPDATE 불가 (42501 거부)', async () => {
      await expect(
        cobilClient.query(
          `UPDATE app.company_feature_module SET enabled = false WHERE company_id = $1`,
          [seed.companyAId]
        )
      ).rejects.toMatchObject({ code: '42501' });
    });

    it('(c) cobil_app 은 app.company_feature_module 테이블에 직접 DELETE 불가 (42501 거부)', async () => {
      await expect(
        cobilClient.query(
          `DELETE FROM app.company_feature_module WHERE company_id = $1`,
          [seed.companyAId]
        )
      ).rejects.toMatchObject({ code: '42501' });
    });

    it('(d) 일반 사용자가 app.set_company_feature_module 호출 시 42501 OPERATOR_REQUIRED 예외 발생', async () => {
      await cobilClient.query('BEGIN');
      await cobilClient.query('SELECT app.begin_request($1, $2, $3)', [seed.userAId, seed.companyAId, seed.branchAId]);

      await expect(
        cobilClient.query(
          `SELECT app.set_company_feature_module($1, 'F', false)`,
          [seed.companyAId]
        )
      ).rejects.toMatchObject({ code: '42501' });

      await cobilClient.query('ROLLBACK');
    });

    it('(e) 운영자(admin)는 app.set_company_feature_module 호출을 통해 모듈 상태를 안전하게 변경할 수 있다', async () => {
      // 회사A: 회계(F) 비활성화
      await adminClient.query(`SELECT app.set_company_feature_module($1, 'F', false)`, [seed.companyAId]);
      // 회사B: 인사(H) 비활성화
      await adminClient.query(`SELECT app.set_company_feature_module($1, 'H', false)`, [seed.companyBId]);

      const resA = await adminClient.query(
        `SELECT company_id, module_id, enabled FROM app.company_feature_module WHERE company_id = $1`,
        [seed.companyAId]
      );
      expect(resA.rows.length).toBe(1);
      expect(resA.rows[0]).toMatchObject({ company_id: seed.companyAId, module_id: 'F', enabled: false });

      const resB = await adminClient.query(
        `SELECT company_id, module_id, enabled FROM app.company_feature_module WHERE company_id = $1`,
        [seed.companyBId]
      );
      expect(resB.rows.length).toBe(1);
      expect(resB.rows[0]).toMatchObject({ company_id: seed.companyBId, module_id: 'H', enabled: false });
    });

    it('(f) RLS 검증: cobil_app 은 세션에 설정된 자기 회사의 행만 조회 가능 (타 회사 데이터 격리)', async () => {
      // 회사A 세션
      await cobilClient.query('BEGIN');
      await cobilClient.query('SELECT app.begin_request($1, $2, $3)', [seed.userAId, seed.companyAId, seed.branchAId]);

      const resA = await cobilClient.query(`SELECT company_id, module_id, enabled FROM app.company_feature_module`);
      expect(resA.rows.length).toBe(1);
      expect(resA.rows[0].company_id).toBe(seed.companyAId);
      expect(resA.rows[0].module_id).toBe('F');
      expect(resA.rows[0].enabled).toBe(false);

      await cobilClient.query('ROLLBACK');

      // 회사B 세션
      await cobilClient.query('BEGIN');
      await cobilClient.query('SELECT app.begin_request($1, $2, null)', [seed.userBId, seed.companyBId]);

      const resB = await cobilClient.query(`SELECT company_id, module_id, enabled FROM app.company_feature_module`);
      expect(resB.rows.length).toBe(1);
      expect(resB.rows[0].company_id).toBe(seed.companyBId);
      expect(resB.rows[0].module_id).toBe('H');
      expect(resB.rows[0].enabled).toBe(false);

      await cobilClient.query('ROLLBACK');
    });
  });

  describe('2. 모듈 카탈로그 및 readFeatureFlags API 검증', () => {
    it('(a) 행 없는 회사는 늘 켜짐 5개(C,B,Z,X,AD)만 true', async () => {
      // 임의의 새 회사 식별자로 조회하여 DB 설정이 없는 경우 100% 기본값(전부 true) 반환 검증
      const unconfiguredCompanyId = crypto.randomUUID();
      const modules = await readCompanyModules(adminClient, unconfiguredCompanyId);
      for (const modId of ALL_W4_MODULE_IDS) {
        expect(modules[modId]).toBe(['C', 'B', 'Z', 'X', 'AD'].includes(modId));
      }
      expect(modules['C']).toBe(true);
    });

    it('(b) readFeatureFlags 반환값에 modules 맵이 포함되며 올바른 상태를 반영한다', async () => {
      await adminClient.query(`SELECT app.set_company_feature_module($1, 'I', true)`, [seed.companyAId]);
      await adminClient.query(`SELECT app.set_company_feature_module($1, 'F', false)`, [seed.companyAId]);
      try {
        const result = await readFeatureFlags(adminClient, seed.companyAId);
        expect(result.modules).toBeDefined();
        expect(result.modules['F']).toBe(false);
        expect(result.modules['I']).toBe(true);
        expect(result.modules['C']).toBe(true);
      } finally {
        await adminClient.query(`DELETE FROM app.company_feature_module WHERE company_id = $1`, [seed.companyAId]);
      }
    });

    it('(c) /api/v2/me/flags GET 요청 시 modules 상태가 정상 응답에 포함된다', async () => {
      await adminClient.query(`SELECT app.set_company_feature_module($1, 'I', true)`, [seed.companyAId]);
      await adminClient.query(`SELECT app.set_company_feature_module($1, 'F', false)`, [seed.companyAId]);
      try {
        const token = await makeBearerToken(seed.userAId);
        const req = new Request('http://localhost/api/v2/me/flags', {
          method: 'GET',
          headers: {
            authorization: `Bearer ${token}`,
            'x-company-id': seed.companyAId,
            'x-branch-id': seed.branchAId,
          },
        });

        const res = await getMeFlags(req);
        expect(res.status).toBe(200);
        const json = await res.json();
        expect(json.modules).toBeDefined();
        expect(json.modules['F']).toBe(false);
        expect(json.modules['I']).toBe(true);
      } finally {
        await adminClient.query(`DELETE FROM app.company_feature_module WHERE company_id = $1`, [seed.companyAId]);
      }
    });
  });

  describe('3. v2 라우트 defineRoute 모듈 차단 및 허용 검증', () => {
    it('(a) 꺼진 모듈(F)의 라우트 호출 시 403 MODULE_DISABLED 반환 및 DB 쓰기 0', async () => {
      await adminClient.query(`SELECT app.set_company_feature_module($1, 'F', false)`, [seed.companyAId]);
      try {
        const beforeCountRes = await adminClient.query(`SELECT count(*)::int AS cnt FROM app.journal_entry WHERE company_id = $1`, [seed.companyAId]);
        const initialCount = beforeCountRes.rows[0].cnt;

        const financeWriteRoute = defineRoute({
          method: 'POST',
          module: 'F', // 회계 모듈
          handler: async (ctx) => {
            // 호출되지 않아야 함
            await ctx.client.query(
              `INSERT INTO app.journal_entry (company_id, tax_unit_id, branch_id, entry_number, entry_date, status, created_by)
             VALUES ($1, $2, $3, 'JE-TEST', CURRENT_DATE, 'DRAFT', $4)`,
              [ctx.companyId, seed.taxUnitAId, ctx.branchId, ctx.memberId]
            );
            return { created: true };
          },
        });

        const token = await makeBearerToken(seed.userAId);
        const req = new Request('http://localhost/api/v2/finance/test', {
          method: 'POST',
          headers: {
            authorization: `Bearer ${token}`,
            'x-company-id': seed.companyAId,
            'x-branch-id': seed.branchAId,
            'idempotency-key': crypto.randomUUID(),
            'content-type': 'application/json',
          },
          body: JSON.stringify({ amount: 1000 }),
        });

        const res = await financeWriteRoute(req);
        expect(res.status).toBe(403);
        const body = await res.json();
        expect(body.error.code).toBe('MODULE_DISABLED');

        // DB 쓰기 0 검증
        const afterCountRes = await adminClient.query(`SELECT count(*)::int AS cnt FROM app.journal_entry WHERE company_id = $1`, [seed.companyAId]);
        expect(afterCountRes.rows[0].cnt).toBe(initialCount);
      } finally {
        await adminClient.query(`DELETE FROM app.company_feature_module WHERE company_id = $1`, [seed.companyAId]);
      }
    });

    it('(b) 켜진 모듈(I)의 라우트 호출 시 정상 동작 (200/201)', async () => {
      await adminClient.query(`SELECT app.set_company_feature_module($1, 'I', true)`, [seed.companyAId]);
      const inventoryRoute = defineRoute({
        method: 'POST',
        module: 'I', // 재고 모듈 (켜져 있음)
        handler: async () => {
          return { success: true, item: 'inventory-action-complete' };
        },
      });

      const token = await makeBearerToken(seed.userAId);
      const req = new Request('http://localhost/api/v2/inventory/test', {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'x-company-id': seed.companyAId,
          'x-branch-id': seed.branchAId,
          'idempotency-key': crypto.randomUUID(),
          'content-type': 'application/json',
        },
        body: JSON.stringify({ action: 'check' }),
      });

      const res = await inventoryRoute(req);
      expect(res.status).toBe(201);
      const body = await res.json();
      expect(body).toEqual({ success: true, item: 'inventory-action-complete' });
    });

    it('(c) module 옵션이 없는 라우트는 경로표로 판정한다(me → C 늘 켜짐)', async () => {
      const generalRoute = defineRoute({
        method: 'GET',
        readOnly: true,
        handler: async () => {
          return { ok: true };
        },
      });

      const token = await makeBearerToken(seed.userAId);
      const req = new Request('http://localhost/api/v2/me/test', {
        method: 'GET',
        headers: {
          authorization: `Bearer ${token}`,
          'x-company-id': seed.companyAId,
          'x-branch-id': seed.branchAId,
        },
      });

      const res = await generalRoute(req);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body).toEqual({ ok: true });
    });
  });
});
