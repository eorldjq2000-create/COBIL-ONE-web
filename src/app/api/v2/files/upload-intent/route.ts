import { z } from 'zod';
import { defineRoute } from '@/server/http/defineRoute';
import { createUploadIntentSession } from '@/server/files/fileService';

const UploadIntentSchema = z.object({
  original_name: z.string().trim().min(1).max(255),
  mime_type: z.string().trim().toLowerCase().min(1),
  size_bytes: z.number().int().positive(),
  sha256: z.string().regex(/^[0-9a-f]{64}$/i),
  owner_type: z.string().trim().min(1),
  owner_id: z.string().uuid(),
  purpose: z.string().trim().min(1),
});

export const POST = defineRoute({
  method: 'POST',
  action: 'create',
  resourceType: 'file_object',
  schema: UploadIntentSchema,
  successStatus: 201,
  idempotencyStoreBody: false,
  handler: async (ctx) => {
    return createUploadIntentSession(
      ctx.client,
      ctx.companyId,
      ctx.branchId ?? null,
      ctx.memberId,
      ctx.input
    );
  },
});
