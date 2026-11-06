import crypto from 'node:crypto';
import { Client } from 'pg';
import {
  initTestDb,
  createTestToken,
  makeReq,
  adminConfig,
  TestEnv,
} from './pgr3_0_fixture';
import { registerResources } from '../../../src/server/resources';
import { salespurchaseResources } from '../../../src/server/resources/domains/sales_purchase';
import {
  GET as getList,
  POST as createRes,
} from '../../../src/app/api/v2/r/[resource]/route';
import {
  GET as getOne,
  PATCH as patchRes,
} from '../../../src/app/api/v2/r/[resource]/[id]/route';
import { POST as transitionRes } from '../../../src/app/api/v2/r/[resource]/[id]/transition/route';
import { POST as cancelRes } from '../../../src/app/api/v2/r/[resource]/[id]/cancel/route';

export { salespurchaseResources };

const ACTIONS = ['create', 'read', 'update', 'cancel', 'approve'];

let registered = false;
// 같은 시험 파일에서 두 번 등록하지 않도록 한 곳에서만 호출한다(중복 이름이면 registerResources 가 던진다)
export function registerPg32(): void {
  if (registered) return;
  registerResources(salespurchaseResources);
  registered = true;
}

export interface Pg32Env extends TestEnv {
  tokenA: string;
  tokenRead: string;
  otherCompanyOrderId: string;
}

export async function withAdmin<T>(
  env: Pick<TestEnv, 'testDbName'>,
  fn: (c: Client) => Promise<T>
): Promise<T> {
  const c = new Client({ ...adminConfig, database: env.testDbName });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

async function retry<T>(fn: () => Promise<T>): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e: any) {
      if (i >= 3 || !/tuple concurrently updated|concurrent/i.test(e.message)) {
        throw e;
      }
      await new Promise((r) => setTimeout(r, 200 + Math.random() * 300));
    }
  }
}

export async function initPg32(prefix: string): Promise<Pg32Env> {
  registerPg32();
  const env = await initTestDb(prefix);
  const otherCompanyOrderId = crypto.randomUUID();
  await retry(() =>
    withAdmin(env, async (c) => {
      for (const def of salespurchaseResources) {
        for (const action of ACTIONS) {
          await c.query(
            `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
             VALUES ($1, $2, $3, $4, $5, 'COMPANY', clock_timestamp() - interval '1 hour')`,
            [crypto.randomUUID(), env.seed.companyAId, env.seed.memberAId, action, def.resourceType]
          );
        }
      }
      // 읽기 권한만 있는 멤버: 영업·구매·무역 읽기만 부여
      for (const def of salespurchaseResources) {
        await c.query(
          `INSERT INTO app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, valid_from)
           VALUES ($1, $2, $3, 'read', $4, 'COMPANY', clock_timestamp() - interval '1 hour')`,
          [crypto.randomUUID(), env.seed.companyAId, env.readOnlyMemberId, def.resourceType]
        );
      }
      // 다른 회사(B) 수주 1건: 회사 A 토큰으로는 404 여야 한다
      const partyB = crypto.randomUUID();
      await c.query(
        `INSERT INTO app.party (id, company_id, party_code, legal_name, normalized_name, status)
         VALUES ($1, $2, 'PB-1', '타사거래처', '타사거래처', 'ACTIVE')`,
        [partyB, env.seed.companyBId]
      );
      await c.query(
        `INSERT INTO app.sales_order (id, company_id, document_no, party_id, order_date)
         VALUES ($1, $2, 'SO-B-1', $3, '2026-01-02')`,
        [otherCompanyOrderId, env.seed.companyBId, partyB]
      );
    })
  );
  return {
    ...env,
    tokenA: await createTestToken(env.seed.userAId),
    tokenRead: await createTestToken(env.readOnlyUserAuthId),
    otherCompanyOrderId,
  };
}

export interface ApiOpts {
  token: string;
  companyId: string;
  body?: any;
  search?: Record<string, string | number | boolean>;
}

// 범용 v2 자원 라우트 호출: GET 목록·단건, POST 생성·transition·cancel, PATCH
export async function api(
  method: 'GET' | 'POST' | 'PATCH',
  resource: string,
  opts: ApiOpts & { id?: string; sub?: 'transition' | 'cancel' }
): Promise<{ status: number; json: any }> {
  const { id, sub, ...rest } = opts;
  const url = `/api/v2/r/${resource}${id ? `/${id}` : ''}${sub ? `/${sub}` : ''}`;
  const req = makeReq({ method, url, ...rest });
  const params = Promise.resolve({ resource, id: id as string });
  let res: Response;
  if (sub === 'transition') res = await transitionRes(req, { params });
  else if (sub === 'cancel') res = await cancelRes(req, { params });
  else if (id) res = await (method === 'GET' ? getOne : patchRes)(req, { params });
  else res = await (method === 'GET' ? getList : createRes)(req, { params });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

export async function countRows(env: Pick<TestEnv, 'testDbName'>, table: string): Promise<number> {
  return withAdmin(env, async (c) => {
    const r = await c.query(`SELECT count(*)::int AS n FROM app.${table}`);
    return r.rows[0].n;
  });
}
