import { POST } from '../../../src/app/api/v2/engines/vat/run/route';
import { GET as list } from '../../../src/app/api/v2/engines/vat/route';
import { GET as detail } from '../../../src/app/api/v2/engines/vat/[id]/route';
import type { VatEnv } from './pgr5_vat_db';
import crypto from 'node:crypto';

export function period(env: VatEnv, start = '2026-01-01', end = '2026-03-31') {
  return { tax_unit_id: env.seed.taxUnitAId, period_start: start, period_end: end, expected_version: 0 };
}

export interface RequestOptions {
  key?: string;
  token?: string;
  companyId?: string;
  branchId?: string;
  noKey?: boolean;
}

function headers(env: VatEnv, opts: RequestOptions): Record<string, string> {
  return {
    authorization: `Bearer ${opts.token ?? env.token}`,
    'x-company-id': opts.companyId ?? env.seed.companyAId,
    ...(opts.branchId ? { 'x-branch-id': opts.branchId } : {}),
  };
}

export async function run(env: VatEnv, body: unknown = period(env), opts: RequestOptions = {}) {
  const response = await POST(new Request('http://localhost/api/v2/engines/vat/run', {
    method: 'POST', headers: { ...headers(env, opts), 'content-type': 'application/json',
      ...(!opts.noKey ? { 'idempotency-key': opts.key ?? crypto.randomUUID() } : {}) },
    body: JSON.stringify(body),
  }));
  return { status: response.status, body: await response.json() };
}

export async function get(env: VatEnv, id?: string, opts: RequestOptions = {}) {
  const request = new Request(`http://localhost/api/v2/engines/vat/${id ?? ''}`, { headers: headers(env, opts) });
  const response = id ? await detail(request, { params: Promise.resolve({ id }) }) :
    await list(new Request(`http://localhost/api/v2/engines/vat?${new URLSearchParams({
      tax_unit_id: env.seed.taxUnitAId, period_start: '2026-01-01', period_end: '2026-03-31',
    })}`, { headers: headers(env, opts) }));
  return { status: response.status, body: await response.json() };
}
