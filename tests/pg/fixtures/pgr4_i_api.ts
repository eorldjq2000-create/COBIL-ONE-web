import crypto from 'node:crypto';
import { POST as createInvite } from '../../../src/app/api/v2/invites/route';
import { POST as acceptInvite } from '../../../src/app/api/v2/invites/accept/route';
import { POST as revokeInvite } from '../../../src/app/api/v2/invites/[id]/revoke/route';
import { createTestToken, makeReq } from './pgr3_0_fixture';
import type { InviteEnv } from './pgr4_i_db';

export { createInvite, acceptInvite, revokeInvite };

export async function requestCreate(env: InviteEnv, body: unknown, options: {
  user_id?: string; company_id?: string; idemKey?: string;
} = {}) {
  return createInvite(makeReq({
    method: 'POST', url: '/api/v2/invites',
    token: await createTestToken(options.user_id ?? env.seed.userAId),
    companyId: options.company_id ?? env.seed.companyAId,
    body, idemKey: options.idemKey,
  }));
}

export async function issuedInvite(env: InviteEnv, email = `${crypto.randomUUID()}@example.test`) {
  const response = await requestCreate(env, { email });
  if (response.status !== 201) throw new Error(`Invite creation status: ${response.status}`);
  const body = await response.json();
  return { ...body, email } as { invite_id: string; token: string; expires_at: string; email: string };
}

export async function requestAccept(token: string, email: string, user_id = crypto.randomUUID(),
  display_name = '초대 회원') {
  const jwt = await createTestToken(user_id, { email });
  return acceptInvite(new Request('http://localhost/api/v2/invites/accept', {
    method: 'POST', headers: { authorization: `Bearer ${jwt}`, 'content-type': 'application/json' },
    body: JSON.stringify({ token, display_name }),
  }));
}

export async function requestRevoke(env: InviteEnv, id: string, options: {
  user_id?: string; company_id?: string;
} = {}) {
  return revokeInvite(makeReq({
    method: 'POST', url: `/api/v2/invites/${id}/revoke`,
    token: await createTestToken(options.user_id ?? env.seed.userAId),
    companyId: options.company_id ?? env.seed.companyAId, body: {},
  }), { params: Promise.resolve({ id }) });
}
