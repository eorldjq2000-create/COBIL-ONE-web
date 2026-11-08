import { defineRoute } from '@/server/http/defineRoute';
import { ProjectActSchema } from '@/server/groupware/w4/schemas';
import { actProject } from '@/server/groupware/w4/projects';

export const POST = defineRoute({
  method: 'POST',
  schema: ProjectActSchema,
  action: 'update',
  resourceType: 'project',
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, memberId, params, input } = ctx;
    const projectId = params.id;
    return await actProject(client, companyId, memberId, projectId, input);
  },
});
