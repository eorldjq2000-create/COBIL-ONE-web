import { Client } from 'pg';
import { adminConfig, cleanupTestDb, createTestToken, initTestDb, makeReq } from './pgr3_0_fixture';

export async function openLogistics() {
  const env = await initTestDb('w4_l');
  const admin = new Client({ ...adminConfig, database: env.testDbName });
  await admin.connect();
  return { ...env, admin, token: await createTestToken(env.seed.userAId) };
}

export type LogisticsEnv = Awaited<ReturnType<typeof openLogistics>>;

export async function closeLogistics(env?: LogisticsEnv) {
  if (env) await env.admin.end();
  await cleanupTestDb(env?.testDbName);
}

export function logisticsRequest(env: LogisticsEnv, url: string, body?: unknown, key?: string) {
  return makeReq({
    method: body === undefined ? 'GET' : 'POST', url, body, idemKey: key,
    token: env.token, companyId: env.seed.companyAId,
  });
}

export async function logisticsCounts(env: LogisticsEnv) {
  const result = await env.admin.query(`SELECT
    (SELECT count(*)::int FROM app.shipment) AS shipments,
    (SELECT count(*)::int FROM app.shipment_line) AS lines,
    (SELECT count(*)::int FROM app.stock_movement) AS movements,
    (SELECT count(*)::int FROM app.journal_entry) AS journals,
    (SELECT count(*)::int FROM app.audit_event) AS audits,
    (SELECT count(*)::int FROM app.realtime_signal) AS signals,
    (SELECT count(*)::int FROM app.outbox_event) AS outbox,
    (SELECT count(*)::int FROM app.inventory_reservation) AS reservations,
    (SELECT count(*)::int FROM app.freight_cost) AS costs,
    (SELECT count(*)::int FROM app.parcel_issue) AS issues`);
  return result.rows[0];
}
