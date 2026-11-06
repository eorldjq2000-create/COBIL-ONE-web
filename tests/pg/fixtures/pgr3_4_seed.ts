import { Client } from 'pg';
import crypto from 'node:crypto';
import { initTestDb, adminConfig, TestEnv } from './pgr3_0_fixture';
import { registerResources } from '../../../src/server/resources';
import { productionplanningResources } from '../../../src/server/resources/domains/production_planning';

export interface PlanEnv extends TestEnv {
  bomId: string;
  routingId: string;
  equipmentId: string;
}

async function withSuper<T>(db: string, fn: (c: Client) => Promise<T>): Promise<T> {
  const c = new Client({ ...adminConfig, database: db });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

/** postgres 슈퍼유저로 센 행 수. 쓰기 0 단언에 쓴다. */
export function countRows(db: string, table: string): Promise<number> {
  return withSuper(db, async (c) => {
    const r = await c.query(`select count(*)::int as n from app.${table}`);
    return r.rows[0].n as number;
  });
}

/** 슈퍼유저로 읽은 행 한 건(응답에서 가려진 열이 DB 에는 있는지 확인용). */
export function readRow(db: string, table: string, id: string): Promise<Record<string, unknown>> {
  return withSuper(db, async (c) => {
    const r = await c.query(`select * from app.${table} where id = $1`, [id]);
    return r.rows[0];
  });
}

/**
 * 이 레인의 자원을 등록하고(중복 이름이면 여기서 throw — 건너뛰지 않는다) 시험 DB 와 부모 행을 만든다.
 * 한 시험 파일에서 한 번만 부른다.
 */
export async function initPlanEnv(name: string): Promise<PlanEnv> {
  registerResources(productionplanningResources);
  const env = await initTestDb(`r4_${name}`);
  const ids = await withSuper(env.testDbName, async (c) => {
    // 읽기 권한만 가진 멤버에게 이 레인의 모든 자원 read 만 부여한다.
    for (const def of productionplanningResources) {
      await c.query(
        `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
         VALUES ($1, $2, $3, 'read', $4, 'COMPANY', clock_timestamp() - interval '1 hour')`,
        [crypto.randomUUID(), env.seed.companyAId, env.readOnlyMemberId, def.resourceType]
      );
    }
    const bomId = crypto.randomUUID();
    const routingId = crypto.randomUUID();
    const equipmentId = crypto.randomUUID();
    const co = env.seed.companyAId;
    await c.query(
      `INSERT INTO app.bom (id, company_id, item_id, revision, valid_from, status)
       VALUES ($1, $2, $3, 'R1', '2026-01-01', 'APPROVED')`,
      [bomId, co, env.seed.itemId]
    );
    await c.query(
      `INSERT INTO app.routing (id, company_id, code, revision) VALUES ($1, $2, 'RT-1', 'R1')`,
      [routingId, co]
    );
    await c.query(
      `INSERT INTO app.equipment (id, company_id, code, name, equipment_type)
       VALUES ($1, $2, 'EQ-1', '프레스', 'PRESS')`,
      [equipmentId, co]
    );
    return { bomId, routingId, equipmentId };
  });
  return { ...env, ...ids };
}
