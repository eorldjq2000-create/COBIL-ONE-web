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
    // 서명 파일은 결재 서명 검사(signature.ts)가 회원 id 와 비교하므로 서버가 소유자를 정한다.
    const input = ctx.input.owner_type === 'approval_signature'
      ? { ...ctx.input, owner_id: ctx.memberId }
      : ctx.input;
    return createUploadIntentSession(
      ctx.client,
      ctx.companyId,
      ctx.branchId ?? null,
      ctx.memberId,
      input
    );
  },
});
