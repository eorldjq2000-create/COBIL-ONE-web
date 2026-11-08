import { randomUUID } from 'node:crypto';
import { makeReq } from './pgr3_0_fixture';
import { POST as submit } from '../../../src/app/api/v2/engines/approval/submit/route';
import { POST as act } from '../../../src/app/api/v2/engines/approval/act/route';
import { GET as inbox } from '../../../src/app/api/v2/engines/approval/inbox/route';
import type { W4Env } from './w4_a_db';

export async function callW4(
  env: W4Env, operation: 'submit' | 'act' | 'inbox', body?: unknown,
  options: { token?: string; key?: string; branchId?: string | null; companyId?: string } = {},
) {
  const req = makeReq({
    method: operation === 'inbox' ? 'GET' : 'POST',
    url: `/api/v2/engines/approval/${operation}`,
    token: options.token ?? env.tokenA,
    companyId: options.companyId ?? env.seed.companyAId,
    idemKey: options.key ?? randomUUID(), body,
  });
  if (options.branchId !== null) req.headers.set('x-branch-id', options.branchId ?? env.seed.branchAId);
  const response = await ({ submit, act, inbox }[operation])(req);
  return { status: response.status, body: await response.json() };
}

export function submission(env: W4Env) {
  return {
    document_type: 'PURCHASE_ORDER', document_id: env.orderId,
    document_version: 1, amount_krw: '11000',
  };
}
