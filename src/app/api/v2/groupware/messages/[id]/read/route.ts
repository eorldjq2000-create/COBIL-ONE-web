import { defineRoute } from '@/server/http/defineRoute';
import { MessageReadSchema } from '@/server/groupware/w4/schemas';
import { markMessageRead } from '@/server/groupware/w4/messages';

export const POST = defineRoute({
  method: 'POST',
  schema: MessageReadSchema,
  action: 'read',
  resourceType: 'message',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, memberId, params, input } = ctx;
    const messageId = params.id;
    return await markMessageRead(
      client,
      companyId,
      memberId,
      messageId,
      input
    );
  },
});
