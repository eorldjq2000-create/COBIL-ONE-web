import { defineRoute } from '@/server/http/defineRoute';
import { memberAccessSchema, setMemberAccess } from '@/server/members/access';

export const runtime = 'nodejs';

const postHandler = defineRoute({
  method: 'POST',
  action: 'manage',
  resourceType: 'membership',
  requireMfa: true,
  schema: memberAccessSchema,
  successStatus: 200,
  handler: ({ client, companyId, memberId, params, input }) =>
    setMemberAccess(client, companyId, memberId, params.memberId, input),
});

export async function POST(req: Request, { params }: { params: Promise<{ memberId: string }> }) {
  return postHandler(req, { params: await params });
}
