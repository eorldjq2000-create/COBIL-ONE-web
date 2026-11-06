import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { rollbackImportJob } from '@/server/import/rollbackJob';

const RollbackSchema = z.object({}).passthrough().optional();

export const POST = defineRoute({
  method: 'POST',
  action: 'update',
  resourceType: 'import_job',
  schema: RollbackSchema,
  successStatus: 200,
  handler: async (ctx) => {
    const { client, companyId, memberId, params } = ctx;
    const jobId = params?.id;
    return await rollbackImportJob(client, companyId, memberId, jobId);
  },
});
