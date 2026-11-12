import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Client } from 'pg';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { initTestDb, cleanupTestDb, adminConfig, TestEnv } from './fixtures/pgr3_0_fixture';
import { bootstrapCompanyBilling } from '@/server/billing/bootstrap';
import { migrate } from '../../scripts/db/migrate.mjs';

describe('PGR65A Module Guard (tests/pg/pgr65a_module_guard.test.ts)', () => {
  let env: TestEnv; let client: Client;

  beforeAll(async () => {
    env = await initTestDb('pgr65a_grd');
    client = new Client({ ...adminConfig, database: env.testDbName });
    await client.connect();
  });

  afterAll(async () => {
    if (client) await client.end();
    await cleanupTestDb(env?.testDbName);
  });

  it('G1 (bootstrap): 판매 모듈 entitlement 생성 제외 (한도형만 등록)', async () => {
    const planVersionId = crypto.randomUUID();
    await client.query(
      `INSERT INTO app.plan_version (id, company_id, plan_code, version_no, price_krw, features, valid_from)
       VALUES ($1, $2, 'BOOT', 1, 0, '{"maxStaff":5,"core":true,"scm":"ACTIVE","finance":true}', '2026-01-01')`,
      [planVersionId, env.seed.companyBId]
    );
    const bootRes = await bootstrapCompanyBilling(client as any, { companyId: env.seed.companyBId, planVersionId });
    expect(bootRes.subscriptionId).toBeTruthy();

    const entRows = (await client.query(
      'SELECT feature_code, limit_value FROM app.entitlement WHERE subscription_id = $1 ORDER BY feature_code',
      [bootRes.subscriptionId]
    )).rows;
    expect(entRows.map(r => r.feature_code)).toEqual(['maxStaff']);
    expect(Number(entRows[0].limit_value)).toBe(5);
  });

  it('G2 (트리거 유무): COBIL_TEST_GRANT_ALL_MODULES 환경변수에 따른 트리거 생성 제어', async () => {
    const trgCount = (await client.query("SELECT count(*)::int as c FROM pg_trigger WHERE tgname = 'test_grant_all_modules' AND NOT tgisinternal")).rows[0].c;
    expect(trgCount).toBe(1);

    const rowsA = (await client.query('SELECT module_id, enabled, access_mode FROM app.company_feature_module WHERE company_id = $1', [env.seed.companyAId])).rows;
    expect(rowsA.length).toBe(18);
    for (const r of rowsA) {
      expect(r.enabled).toBe(true);
      expect(r.access_mode).toBe('ON');
    }

    const testDbNoTrg = `cobil_pgtest_res_pgr65a_nt_${crypto.randomBytes(4).toString('hex')}`;
    const rootAdmin = new Client({ ...adminConfig, database: 'postgres' });
    await rootAdmin.connect();
    await rootAdmin.query(`CREATE DATABASE ${testDbNoTrg}`);

    const prev = process.env.COBIL_TEST_GRANT_ALL_MODULES;
    try {
      delete process.env.COBIL_TEST_GRANT_ALL_MODULES;
      await migrate({ database: testDbNoTrg, pgConfig: adminConfig });
      const noTrgClient = new Client({ ...adminConfig, database: testDbNoTrg });
      await noTrgClient.connect();
      try {
        const c = (await noTrgClient.query("SELECT count(*)::int as c FROM pg_trigger WHERE tgname = 'test_grant_all_modules' AND NOT tgisinternal")).rows[0].c;
        expect(c).toBe(0);
        const gone = (await noTrgClient.query("SELECT to_regprocedure('app.test_grant_all_modules()') IS NULL AS gone")).rows[0].gone;
        expect(gone).toBe(true);
      } finally {
        await noTrgClient.end();
      }
    } finally {
      if (prev !== undefined) process.env.COBIL_TEST_GRANT_ALL_MODULES = prev;
      await rootAdmin.query(`DROP DATABASE IF EXISTS ${testDbNoTrg} WITH (FORCE)`).catch(() => {});
      await rootAdmin.end().catch(() => {});
    }
  });

  it('G3 (문자열): COBIL_TEST_GRANT_ALL_MODULES 누출 방지 검증', () => {
    const rootDir = path.resolve(__dirname, '../../');
    const needle = 'COBIL_TEST_GRANT_ALL_MODULES';
    const foundFiles: string[] = [];

    const searchFile = (filePath: string) => {
      if (!fs.existsSync(filePath)) return;
      const content = fs.readFileSync(filePath, 'utf8');
      if (content.includes(needle)) {
        foundFiles.push(path.relative(rootDir, filePath).replace(/\\/g, '/'));
      }
    };

    const walkDir = (dir: string, filter?: (p: string) => boolean) => {
      if (!fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walkDir(fullPath, filter);
        } else if (!filter || filter(fullPath)) {
          searchFile(fullPath);
        }
      }
    };

    for (const base of [rootDir, path.join(rootDir, 'apps/admin')]) {
      if (fs.existsSync(base)) {
        for (const f of fs.readdirSync(base)) {
          if (f.startsWith('.env')) searchFile(path.join(base, f));
        }
      }
    }

    walkDir(path.join(rootDir, '.github/workflows'));
    searchFile(path.join(rootDir, 'vercel.json'));
    searchFile(path.join(rootDir, 'apps/admin/vercel.json'));
    searchFile(path.join(rootDir, 'package.json'));
    searchFile(path.join(rootDir, 'apps/admin/package.json'));

    walkDir(path.join(rootDir, 'scripts'), (p) => {
      const rel = path.relative(rootDir, p).replace(/\\/g, '/');
      return rel !== 'scripts/db/migrate.mjs';
    });

    walkDir(path.join(rootDir, 'src'), (p) => p.endsWith('.ts') || p.endsWith('.tsx'));

    expect(foundFiles).toEqual([]);

    const pgConf = fs.readFileSync(path.join(rootDir, 'vitest.pg.config.mts'), 'utf8');
    expect(pgConf).toContain("COBIL_TEST_GRANT_ALL_MODULES: '1'");

    for (const conf of ['vitest.config.mts', 'vitest.ui.config.mts']) {
      const p = path.join(rootDir, conf);
      if (fs.existsSync(p)) {
        const content = fs.readFileSync(p, 'utf8');
        expect(content).not.toContain(needle);
      }
    }
  });
});
