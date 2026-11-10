import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { HttpError } from '@/server/http/errors';
import { executeInspection, type ExecuteInspectionInput } from '@/server/quality/executeInspection';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const ExecuteInspectionSchema = z.object({
  spec_id: z.string().uuid(),
  samples: z.array(z.record(z.string(), z.union([z.number(), z.string()]))).min(1).max(500),
  notes: z.string().max(2000).optional(),
}).strict();

export const POST = defineRoute({
  method: 'POST',
  action: 'update',
  resourceType: 'quality_inspection',
  schema: ExecuteInspectionSchema,
  successStatus: 200,
  handler: async (ctx) => {
    const id = (ctx.params as Record<string, string> | undefined)?.id;
    if (!id || !UUID_REGEX.test(id)) {
      throw new HttpError(400, 'VALIDATION_ERROR', '유효한 UUID가 아닙니다');
    }
    const input: ExecuteInspectionInput = ctx.input;
    return await executeInspection(
      ctx.client,
      ctx.companyId,
      ctx.memberId,
      id,
      input
    );
  },
});
