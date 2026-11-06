import { Client } from 'pg';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { migrate } from '../../../scripts/db/migrate.mjs';
import { seedTestData, SeedData } from './seed';
import { setPool, closePool } from '../../../src/server/db/pool';
import { adminConfig, createTestToken, setupAuthEnv } from './pgr3_0_fixture';
import { registerResources } from '../../../src/server/resources';
import { inventorylogisticsResources } from '../../../src/server/resources/domains/inventory_logistics';

export interface R3Env {
  testDbName: string;
  seed: SeedData;
  tokenA: string;
  tokenB: string;
  tokenRO: string; // read 권한만 있는 멤버(회사 A)
}

// 시험 도우미 하나로 모은다: 파일당 한 번만 등록하고, 이름 중복이면 그대로 던진다.
let registered = false;
export function registerLane(): void {
  if (registered) throw new Error('registerLane 은 한 파일에서 한 번만 부른다');
  registered = true;
  registerResources(inventorylogisticsResources);
}

// 다른 레인이 같은 클러스터를 쓰므로 롤 생성·마이그레이션 경합은 몇 번 다시 시도한다.
async function createMigratedDb(): Promise<string> {
  let last: unknown;
  for (let i = 0; i < 12; i++) {
    const name = `cobil_pgtest_r3_${crypto.randomBytes(5).toString('hex')}`;
    const admin = new Client({ ...adminConfig, database: 'postgres' });
    await admin.connect();
    await admin.query(`CREATE DATABASE ${name}`);
    await admin.end();
    try {
      await migrate({ database: name, pgConfig: adminConfig });
      return name;
    } catch (err: any) {
      last = err;
      await dropDb(name);
      if (!/concurrent/i.test(String(err?.message))) throw err;
      await new Promise((r) => setTimeout(r, 500 + Math.random() * 2000));
    }
  }
  throw last;
}

export async function initR3Db(readTypes: string[]): Promise<R3Env> {
  await setupAuthEnv();
  const testDbName = await createMigratedDb();
  setPool({ database: testDbName });
  const c = new Client({ ...adminConfig, database: testDbName });
  await c.connect();
  const seed = await seedTestData(c);
  const roAuthId = crypto.randomUUID();
  const roMemberId = crypto.randomUUID();
  await c.query(
    `INSERT INTO app.member (id, company_id, auth_user_id, display_name, status)
     VALUES ($1, $2, $3, '읽기전용', 'ACTIVE')`,
    [roMemberId, seed.companyAId, roAuthId]
  );
  await c.query(
    `INSERT INTO app.membership (id, company_id, member_id, status, valid_from)
     VALUES ($1, $2, $3, 'ACTIVE', CURRENT_DATE)`,
    [crypto.randomUUID(), seed.companyAId, roMemberId]
  );
  for (const rt of readTypes) {
    await c.query(
      `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
       VALUES ($1, $2, $3, 'read', $4, 'COMPANY', clock_timestamp() - interval '1 hour')`,
      [crypto.randomUUID(), seed.companyAId, roMemberId, rt]
    );
  }
  await c.end();
  return {
    testDbName,
    seed,
    tokenA: await createTestToken(seed.userAId),
    tokenB: await createTestToken(seed.userBId),
    tokenRO: await createTestToken(roAuthId),
  };
}

async function dropDb(name: string): Promise<void> {
  const admin = new Client({ ...adminConfig, database: 'postgres' });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await admin.end();
}

export async function cleanupR3Db(env?: R3Env): Promise<void> {
  await closePool();
  if (env) await dropDb(env.testDbName);
}

// postgres 슈퍼유저로 직접 읽고 쓴다(RLS 무관) — 쓰기 0건 단언과 시드용.
export async function sql<T = any>(
  env: R3Env,
  text: string,
  values: any[] = []
): Promise<T[]> {
  const c = new Client({ ...adminConfig, database: env.testDbName });
  await c.connect();
  try {
    return (await c.query(text, values)).rows;
  } finally {
    await c.end();
  }
}

export async function countRows(env: R3Env, table: string): Promise<number> {
  const r = await sql(env, `SELECT count(*)::int AS n FROM app."${table}"`);
  return r[0].n;
}

// 도메인 지도의 7·8·12절에서 "- 테이블:" 과 "- 상태:" 를 파일에서 읽는다.
const STATE_ENTITY: Record<string, string> = {
  이동: 'stock_movement',
  LOT: 'inventory_lot',
  실사: 'inventory_count',
  배송: 'shipment',
  배차표: 'dispatch_sheet',
  오류: 'parcel_issue',
};

export function parseDomainMap(sections = [7, 8, 12]) {
  const file = path.resolve(
    process.cwd(),
    'docs/design/pg-rebuild/01_domain_map.md'
  );
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  const tables = new Set<string>();
  const edges: Record<string, Set<string>> = {};
  let cur = 0;
  for (const line of lines) {
    const h = /^## (\d+)\./.exec(line);
    if (h) cur = Number(h[1]);
    if (!sections.includes(cur)) continue;
    if (line.startsWith('- 테이블:')) {
      for (const m of line.matchAll(/`([a-z_0-9]+)`/g)) tables.add(m[1]);
    }
    if (line.startsWith('- 상태:')) {
      for (const seg of line.slice('- 상태:'.length).split(';')) {
        const chain = /`([^`]*→[^`]*)`/.exec(seg);
        if (!chain) continue;
        const label = seg.slice(0, seg.indexOf('`')).trim();
        const table = cur === 12 ? 'subcontract_order' : STATE_ENTITY[label];
        const steps = chain[1].split('→').map((s) => s.trim().split('/'));
        const set = (edges[table] ??= new Set());
        for (let i = 0; i + 1 < steps.length; i++)
          for (const a of steps[i]) for (const b of steps[i + 1]) set.add(`${a}>${b}`);
      }
    }
  }
  return { tables, edges };
}
