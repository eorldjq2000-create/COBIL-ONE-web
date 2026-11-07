import crypto from 'node:crypto';
import { Client } from 'pg';
import {
  initTestDb,
  createTestToken,
  makeReq,
  adminConfig,
  TestEnv,
} from './pgr3_0_fixture';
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
export interface Pg81Env extends TestEnv {
  tokenA: string;
  tokenB: string;
  tokenRO: string;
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

export async function initPg81(prefix = 'pgr8_1'): Promise<Pg81Env> {
  const env = await initTestDb(prefix);
  const actions = ['create', 'read', 'update', 'cancel', 'approve'];
  const rTypes = [
    'purchase_requisition',
    'purchase_requisition_line',
    'sales_quotation',
    'sales_quotation_line',
    'stock_balance',
    'item',
    'sample_request',
    'party',
  ];

  await withAdmin(env, async (c) => {
    for (const rt of rTypes) {
      for (const act of actions) {
        await c.query(
          `INSERT INTO app.permission_grant (
            id, company_id, member_id, action, resource_type, scope_type, valid_from
          ) VALUES ($1, $2, $3, $4, $5, 'COMPANY', clock_timestamp() - interval '1 hour')`,
          [crypto.randomUUID(), env.seed.companyAId, env.seed.memberAId, act, rt]
        );
        await c.query(
          `INSERT INTO app.permission_grant (
            id, company_id, member_id, action, resource_type, scope_type, valid_from
          ) VALUES ($1, $2, $3, $4, $5, 'COMPANY', clock_timestamp() - interval '1 hour')`,
          [crypto.randomUUID(), env.seed.companyBId, env.seed.memberBId, act, rt]
        );
      }
    }
  });

  return {
    ...env,
    tokenA: await createTestToken(env.seed.userAId),
    tokenB: await createTestToken(env.seed.userBId),
    tokenRO: await createTestToken(env.readOnlyUserAuthId),
  };
}

export interface ApiOpts {
  token: string;
  companyId: string;
  body?: any;
  search?: Record<string, string | number | boolean>;
}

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
