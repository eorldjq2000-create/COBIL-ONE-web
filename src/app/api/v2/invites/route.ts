import { defineRoute } from '@/server/http/defineRoute';
import { createInviteSchema } from '@/server/invites/schema';
import { createInvite } from '@/server/invites/service';

export const runtime = 'nodejs';

export const POST = defineRoute({
  method: 'POST',
  action: 'manage',
  resourceType: 'membership',
  idempotencyStoreBody: false,
  schema: createInviteSchema,
  successStatus: 201,
  handler: ({ client, input }) => createInvite(client, input),
});
