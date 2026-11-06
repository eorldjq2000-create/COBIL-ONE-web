import { randomUUID } from 'node:crypto';
import { Client } from 'pg';
import {
  adminConfig, createTestToken, initTestDb, makeReq, type TestEnv,
} from './pgr3_0_fixture';
import { POST as create } from '../../../src/app/api/v2/d/[doc]/route';
import { PUT as replace } from '../../../src/app/api/v2/d/[doc]/[id]/lines/route';
import { POST as confirm } from '../../../src/app/api/v2/d/[doc]/[id]/confirm/route';

export interface DocumentEnv extends TestEnv {
  tokenA: string;
  tokenDenied: string;
  otherId: string;
}

export async function admin<T>(env: TestEnv, fn: (client: Client) => Promise<T>): Promise<T> {
  const client = new Client({ ...adminConfig, database: env.testDbName });
  await client.connect();
  try { return await fn(client); }
  finally { await client.end(); }
}

export async function initDocuments(): Promise<DocumentEnv> {
  const env = await initTestDb('pgr4_0');
  const otherId = randomUUID();
  await admin(env, async (client) => {
    await client.query(
      `INSERT INTO app.purchase_order (id, company_id, document_no, supplier_id, order_date)
       VALUES ($1, $2, 'PO-B-1', $3, '2026-11-07')`,
      [otherId, env.seed.companyBId, randomUUID()]
    );
  });
  return {
    ...env, otherId,
    tokenA: await createTestToken(env.seed.userAId),
    tokenDenied: await createTestToken(env.seed.userNoPermId),
  };
}

export function documentBody(env: DocumentEnv, count = 3, supply = '100', tax = '10') {
  const supplyTotal = (BigInt(supply) * BigInt(count)).toString();
  const taxTotal = (BigInt(tax) * BigInt(count)).toString();
  return {
    header: {
      supplier_id: env.seed.partyId, order_date: '2026-11-07',
      supply_amount_krw: supplyTotal, tax_amount_krw: taxTotal,
      total_amount_krw: (BigInt(supplyTotal) + BigInt(taxTotal)).toString(),
    },
    lines: Array.from({ length: count }, () => ({
      item_id: env.seed.itemId, quantity: '1', unit_price: '100',
      supply_amount_krw: supply, tax_amount_krw: tax,
    })),
  };
}

export async function api(
  env: DocumentEnv, action: 'create' | 'replace' | 'confirm', body: unknown,
  options: { id?: string; token?: string; doc?: string; idemKey?: string; branchId?: string } = {}
): Promise<{ status: number; json: any }> {
  const doc = options.doc ?? 'purchase-orders';
  const id = options.id ?? randomUUID();
  const suffix = action === 'create' ? '' : `/${id}/${action === 'replace' ? 'lines' : 'confirm'}`;
  const request = makeReq({
    method: action === 'replace' ? 'PUT' : 'POST', url: `/api/v2/d/${doc}${suffix}`,
    token: options.token ?? env.tokenA, companyId: env.seed.companyAId,
    idemKey: options.idemKey, body,
  });
  if (options.branchId) request.headers.set('x-branch-id', options.branchId);
  const handler = action === 'create' ? create : action === 'replace' ? replace : confirm;
  const response = await handler(request, { params: Promise.resolve({ doc, id }) });
  return { status: response.status, json: await response.json() };
}

export async function snapshot(env: DocumentEnv) {
  return admin(env, async (client) => {
    const headers = await client.query('SELECT * FROM app.purchase_order ORDER BY id');
    const lines = await client.query('SELECT * FROM app.purchase_order_line ORDER BY id');
    const audit = await client.query('SELECT count(*)::int AS n FROM app.audit_event');
    const idem = await client.query("SELECT count(*)::int AS n FROM app.outbox_event WHERE topic = 'idempotency'");
    return { headers: headers.rows, lines: lines.rows, audit: audit.rows, idem: idem.rows };
  });
}
