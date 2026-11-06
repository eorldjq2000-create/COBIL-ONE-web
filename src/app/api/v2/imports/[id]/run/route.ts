import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { runImportJob } from '@/server/import/runJob';

const RunSchema = z.object({}).passthrough().optional();

export const POST = defineRoute({
  method: 'POST',
  action: 'update',
  resourceType: 'import_job',
  schema: RunSchema,
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, memberId, params } = ctx;
    const jobId = params?.id;
    return await runImportJob(client, companyId, memberId, jobId);
  },
});
