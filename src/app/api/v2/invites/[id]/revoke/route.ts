import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { inviteIdSchema } from '@/server/invites/schema';
import { revokeInvite } from '@/server/invites/service';

export const runtime = 'nodejs';

const revoke = defineRoute({
  method: 'POST',
  action: 'manage',
  resourceType: 'membership',
  successStatus: 200,
  handler: ({ client, params }) => {
    const parsed = inviteIdSchema.safeParse(params.id);
    if (!parsed.success) {
      throw new HttpError(400, 'VALIDATION_ERROR', '초대 ID가 올바르지 않습니다');
    }
    return revokeInvite(client, parsed.data);
  },
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const resolvedParams = await params;
  return revoke(req, { params: resolvedParams });
}
