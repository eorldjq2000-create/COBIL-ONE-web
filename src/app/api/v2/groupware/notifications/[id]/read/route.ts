import { defineRoute } from '@/server/http/defineRoute';
import { NotificationReadSchema } from '@/server/groupware/w4/schemas';
import { readNotification } from '@/server/groupware/w4/notifications';

export const POST = defineRoute({
  method: 'POST',
  schema: NotificationReadSchema,
  action: 'read',
  resourceType: 'notification_inbox',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, memberId, params, input } = ctx;
    const notificationId = params.id;
    return await readNotification(
      client,
      companyId,
      memberId,
      notificationId,
      input
    );
  },
});
