import { defineRoute } from '@/server/http/defineRoute';
import {
  getMemberPermissions,
  memberPermissionsSchema,
  putMemberPermissions,
} from '@/server/members/permissions';

export const runtime = 'nodejs';

const getHandler = defineRoute({
  method: 'GET',
  readOnly: true,
  action: 'read',
  resourceType: 'membership',
  requireMfa: true,
  handler: ({ client, companyId, memberId, params }) =>
    getMemberPermissions(client, companyId, memberId, params.memberId),
});

const putHandler = defineRoute({
  method: 'PUT',
  action: 'manage',
  resourceType: 'membership',
  requireMfa: true,
  schema: memberPermissionsSchema,
  successStatus: 200,
  handler: ({ client, companyId, memberId, params, input }) =>
    putMemberPermissions(client, companyId, memberId, params.memberId, input),
});

export async function GET(req: Request, { params }: { params: Promise<{ memberId: string }> }) {
  return getHandler(req, { params: await params });
}

export async function PUT(req: Request, { params }: { params: Promise<{ memberId: string }> }) {
  return putHandler(req, { params: await params });
}
