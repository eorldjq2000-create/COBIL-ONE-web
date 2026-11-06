import { Client } from 'pg';
import crypto from 'node:crypto';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './seed';
import { setPool, closePool } from '../../../src/server/db/pool';
import { adminConfig, createTestToken } from './pgr3_0_fixture';
import { registerResources } from '../../../src/server/resources/registry';
import { master2Resources } from '../../../src/server/resources/domains/master2';

export interface M2Env {
  dbName: string;
  seed: SeedData;
  db: Client; // postgres 슈퍼유저 연결(시드·열 조회·행 수 확인용)
  tokenA: string;
  tokenReadOnly: string;
  // 회사 B 의 대표 행(회사 A 토큰으로 접근하면 404 여야 한다)
  b: { partySiteId: string; priceListId: string; opportunityId: string; ecoId: string; projectId: string };
}

const ACTIONS = ['create', 'read', 'update', 'cancel', 'approve'];

// 동시 실행 레인과 같은 클러스터를 쓰므로 롤·카탈로그 경합만 재시도한다.
async function withRetry<T>(fn: () => Promise<T>, max = 5): Promise<T> {
  let last: any;
  for (let i = 0; i < max; i++) {
    try {
      return await fn();
    } catch (err: any) {
      last = err;
      if (!/tuple concurrently updated|concurrent|already exists/i.test(String(err?.message))) throw err;
      await new Promise((r) => setTimeout(r, 200 + Math.random() * 300));
    }
  }
  throw last;
}

async function dropDb(name: string) {
  const admin = new Client({ ...adminConfig, database: 'postgres' });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.end();
}

async function grantAll(db: Client, companyId: string, memberId: string, actions: string[]) {
  for (const def of master2Resources) {
    for (const action of actions) {
      await db.query(
        `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
         VALUES ($1, $2, $3, $4, $5, 'COMPANY', clock_timestamp() - interval '1 hour')`,
        [crypto.randomUUID(), companyId, memberId, action, def.resourceType]
      );
    }
  }
}

async function seedCompanyB(db: Client, seed: SeedData): Promise<M2Env['b']> {
  const id = () => crypto.randomUUID();
  const b = { partySiteId: id(), priceListId: id(), opportunityId: id(), ecoId: id(), projectId: id() };
  const partyB = id();
  const c = seed.companyBId;
  await db.query(
    `INSERT INTO app.party (id, company_id, party_code, legal_name, normalized_name) VALUES ($1, $2, 'PB-1', '타사거래처', '타사거래처')`,
    [partyB, c]
  );
  await db.query(
    `INSERT INTO app.party_site (id, company_id, party_id, site_code, name, valid_from) VALUES ($1, $2, $3, 'S1', '타사사이트', CURRENT_DATE)`,
    [b.partySiteId, c, partyB]
  );
  await db.query(
    `INSERT INTO app.price_list (id, company_id, code, name, currency_code, valid_from) VALUES ($1, $2, 'PL-B', '타사가격표', 'KRW', CURRENT_DATE)`,
    [b.priceListId, c]
  );
  await db.query(
    `INSERT INTO app.crm_opportunity (id, company_id, opportunity_no, stage) VALUES ($1, $2, 'OP-B', 'S1')`,
    [b.opportunityId, c]
  );
  await db.query(
    `INSERT INTO app.engineering_change_order (id, company_id, document_no, title) VALUES ($1, $2, 'ECO-B-1', '타사ECO')`,
    [b.ecoId, c]
  );
  await db.query(
    `INSERT INTO app.project (id, company_id, project_code, name, starts_on) VALUES ($1, $2, 'PJ-B', '타사프로젝트', CURRENT_DATE)`,
    [b.projectId, c]
  );
  return b;
}

// 시험 DB 생성 + 마이그레이션 + 시드 + master2 등록(이름 중복이면 그대로 실패)
export async function initMaster2Env(): Promise<M2Env> {
  registerResources(master2Resources);
  return withRetry(async () => {
    const dbName = `cobil_pgtest_r1_${crypto.randomBytes(4).toString('hex')}`;
    setPool({ database: dbName });
    await dropDb(dbName);
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${dbName}`);
    await admin.end();
    try {
      await migrate({ database: dbName, pgConfig: adminConfig });
    } catch (err) {
      await dropDb(dbName);
      throw err;
    }
    const db = new Client({ ...adminConfig, database: dbName });
    await db.connect();
    const seed = await seedTestData(db);
    await grantAll(db, seed.companyAId, seed.memberAId, ACTIONS);

    const roAuthId = crypto.randomUUID();
    const roMemberId = crypto.randomUUID();
    await db.query(
      `INSERT INTO app.member (id, company_id, auth_user_id, display_name, status) VALUES ($1, $2, $3, '읽기전용자', 'ACTIVE')`,
      [roMemberId, seed.companyAId, roAuthId]
    );
    await db.query(
      `INSERT INTO app.membership (id, company_id, member_id, status, valid_from) VALUES ($1, $2, $3, 'ACTIVE', CURRENT_DATE)`,
      [crypto.randomUUID(), seed.companyAId, roMemberId]
    );
    await grantAll(db, seed.companyAId, roMemberId, ['read']);

    const b = await seedCompanyB(db, seed);
    const tokenA = await createTestToken(seed.userAId);
    const tokenReadOnly = await createTestToken(roAuthId);
    return { dbName, seed, db, tokenA, tokenReadOnly, b };
  });
}

export async function cleanupMaster2Env(env?: M2Env): Promise<void> {
  await env?.db.end().catch(() => undefined);
  await closePool();
  if (env) await dropDb(env.dbName);
}
