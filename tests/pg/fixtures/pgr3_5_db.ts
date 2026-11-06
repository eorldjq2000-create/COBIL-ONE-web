import crypto from 'node:crypto';
import { Client } from 'pg';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { setPool } from '../../../src/server/db/pool';
import { registerResources } from '../../../src/server/resources';
import { qualityfinanceResources } from '../../../src/server/resources/domains/quality_finance';
import { seedTestData } from './seed';
import { adminConfig, cleanupTestDb, setupAuthEnv, type TestEnv } from './pgr3_0_fixture';

export async function initQualityFinanceDb(): Promise<TestEnv> {
  await setupAuthEnv();
  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const testDbName = `cobil_pgtest_r5_${crypto.randomBytes(6).toString('hex')}`;
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    try {
      await admin.query(`CREATE DATABASE ${testDbName}`);
    } finally {
      await admin.end();
    }

    try {
      await migrate({ database: testDbName, pgConfig: adminConfig });
      const client = new Client({ ...adminConfig, database: testDbName });
      await client.connect();
      try {
        const seed = await seedTestData(client);
        const readOnlyUserAuthId = crypto.randomUUID();
        const readOnlyMemberId = crypto.randomUUID();
        await client.query(
          `INSERT INTO app.member (id, company_id, auth_user_id, display_name)
           VALUES ($1, $2, $3, 'PGR3-5 읽기 전용')`,
          [readOnlyMemberId, seed.companyAId, readOnlyUserAuthId]
        );
        await client.query(
          `INSERT INTO app.membership (company_id, member_id, valid_from, status)
           VALUES ($1, $2, CURRENT_DATE, 'ACTIVE')`,
          [seed.companyAId, readOnlyMemberId]
        );
        await client.query(
          `INSERT INTO app.permission_grant
           (company_id, member_id, action, resource_type, scope_type, valid_from)
           SELECT $1, $2, 'read', resource_type, 'COMPANY',
                  clock_timestamp() - interval '1 hour'
           FROM unnest($3::text[]) AS resource_type`,
          [seed.companyAId, readOnlyMemberId, qualityfinanceResources.map((def) => def.resourceType)]
        );
        setPool({ database: testDbName });
        return { testDbName, seed, readOnlyUserAuthId, readOnlyMemberId };
      } finally {
        await client.end();
      }
    } catch (error) {
      await cleanupTestDb(testDbName);
      lastError = error;
      const message = String(error);
      if (message.includes('tuple concurrently updated') || message.includes('already exists')) {
        await new Promise((resolve) => setTimeout(resolve, 200 * attempt));
        continue;
      }
      throw error;
    }
  }
  throw lastError;
}

let registered = false;

// 같은 시험 파일 안에서 두 번 등록하지 않는 단일 도우미. 이름이 겹치면 registerResources 가 던진다.
export function registerQualityFinance(): void {
  if (registered) return;
  registerResources(qualityfinanceResources);
  registered = true;
}

export async function openQualityFinanceAdmin(env: TestEnv): Promise<Client> {
  const client = new Client({ ...adminConfig, database: env.testDbName });
  await client.connect();
  return client;
}

export async function rowCount(client: Client, table: string): Promise<number> {
  if (!qualityfinanceResources.some((def) => def.table === table)) {
    throw new Error('이 레인에 등록된 테이블만 집계할 수 있습니다');
  }
  const result = await client.query(`SELECT count(*)::int AS count FROM app."${table}"`);
  return result.rows[0].count;
}
