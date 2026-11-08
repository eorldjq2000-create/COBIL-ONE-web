import { defineRoute } from '@/server/http/defineRoute';
import { TaskActSchema } from '@/server/groupware/w4/schemas';
import { actCollaborationTask } from '@/server/groupware/w4/tasks';

export const POST = defineRoute({
  method: 'POST',
  schema: TaskActSchema,
  action: 'update',
  resourceType: 'collaboration_task',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, memberId, params, input } = ctx;
    const taskId = params.id;
    return await actCollaborationTask(
      client,
      companyId,
      memberId,
      taskId,
      input
    );
  },
});
