import { randomUUID } from 'node:crypto';
import { makeReq } from './pgr3_0_fixture';
import { POST as submit } from '../../../src/app/api/v2/engines/approval/submit/route';
import { POST as act } from '../../../src/app/api/v2/engines/approval/act/route';
import { GET as inbox } from '../../../src/app/api/v2/engines/approval/inbox/route';
import { POST as definition, GET as forms } from '../../../src/app/api/v2/engines/approval/forms/route';
import { GET as form } from '../../../src/app/api/v2/engines/approval/forms/[id]/route';
import type { W4Env } from './w4_a_db';

export async function callW4(
  env: W4Env, operation: 'submit' | 'act' | 'inbox' | 'definition' | 'forms' | 'form', body?: unknown,
  options: { token?: string; key?: string; branchId?: string | null; companyId?: string; id?: string; inspect?: boolean } = {},
) {
  const read = ['inbox', 'forms', 'form'].includes(operation);
  const req = makeReq({
    method: read ? 'GET' : 'POST',
    url: `/api/v2/engines/approval/${operation === 'definition' ? 'forms' : operation}`,
    token: options.token ?? env.tokenA,
    companyId: options.companyId ?? env.seed.companyAId,
    idemKey: options.key ?? randomUUID(), body,
  });
  if (options.branchId !== null) req.headers.set('x-branch-id', options.branchId ?? env.seed.branchAId);
  if (options.inspect) req.headers.set('x-impersonation-session', randomUUID());
  const response = operation === 'form'
    ? await form(req, { params: Promise.resolve({ id: options.id }) })
    : await ({ submit, act, inbox, definition, forms }[operation])(req);
  return { status: response.status, body: await response.json() };
}

export function definitionInput(env: W4Env) {
  return {
    code: 'PURCHASE_ORDER', document_type: 'PURCHASE_ORDER', condition: {},
    form: { fields: [], signature_required: false },
    steps: [{ step_no: 1, approver_rule: { type: 'MEMBER', member_id: env.memberBId } }],
  };
}

export function decision(instanceId: string, version = 1, action = 'APPROVE', comment?: string) {
  return {
    instance_id: instanceId,
    expected_version: version,
    action,
    ...(action === 'REJECT' ? { comment: comment ?? '시험 반려 사유' } : (comment !== undefined ? { comment } : {})),
  };
}

export function submission(env: W4Env) {
  return {
    document_type: 'PURCHASE_ORDER', document_id: env.orderId,
    document_version: 1, amount_krw: '11000',
  };
}
