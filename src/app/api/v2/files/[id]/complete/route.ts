import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { completeFileUpload } from '@/server/files/fileService';

const CompleteUploadSchema = z.object({}).strict();

export const POST = defineRoute({
  method: 'POST',
  action: 'create',
  resourceType: 'file_object',
  schema: CompleteUploadSchema,
  successStatus: 200,
  handler: async (ctx) => {
    const fileId = ctx.params.id;
    return completeFileUpload(
      ctx.client,
      ctx.companyId,
      ctx.memberId,
      fileId
    );
  },
});
