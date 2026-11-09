import { randomUUID } from 'node:crypto';
import { initMrpEnv, closeMrpEnv, type MrpEnv } from './pgr5_mrp_env';

export type W4Env = MrpEnv;
export const initW4 = initMrpEnv;
export const closeW4 = closeMrpEnv;

export function request(env: W4Env, path: string, body?: unknown, options: {
  token?: string; company?: string; branch?: string | null; key?: string;
  method?: string;
} = {}) {
  const method = options.method ?? (body === undefined ? 'GET' : 'POST');
  const headers: Record<string, string> = {
    authorization: `Bearer ${options.token ?? env.token}`,
    'x-company-id': options.company ?? env.seed.companyAId,
  };
  const branch = options.branch === undefined ? env.seed.branchAId : options.branch;
  if (branch !== null && branch !== undefined) headers['x-branch-id'] = branch;
  if (body !== undefined) {
    headers['content-type'] = 'application/json';
    headers['idempotency-key'] = options.key ?? randomUUID();
  }
  return new Request(`http://localhost/api/v2/${path}`, {
    method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

export async function ledgerCounts(env: W4Env) {
  return (await env.db.query(`SELECT
    (SELECT count(*)::int FROM app.stock_movement) AS movements,
    (SELECT count(*)::int FROM app.production_material) AS materials,
    (SELECT count(*)::int FROM app.production_output) AS outputs,
    (SELECT count(*)::int FROM app.wip_event) AS wip,
    (SELECT count(*)::int FROM app.cost_component) AS costs,
    (SELECT count(*)::int FROM app.audit_event) AS audits,
    (SELECT count(*)::int FROM app.realtime_signal) AS signals,
    (SELECT count(*)::int FROM app.outbox_event WHERE topic='idempotency') AS keys
  `)).rows[0];
}
