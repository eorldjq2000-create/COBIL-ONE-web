import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { validateJobRows } from '@/server/import/validateRows';

const ValidateSchema = z.object({}).passthrough().optional();

export const POST = defineRoute({
  method: 'POST',
  action: 'update',
  resourceType: 'import_job',
  schema: ValidateSchema,
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, memberId, params } = ctx;
    const jobId = params?.id;
    return await validateJobRows(client, companyId, memberId, jobId);
  },
});
