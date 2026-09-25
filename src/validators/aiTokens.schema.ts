import { z } from 'zod';
import { DocIdSchema, IdemKeySchema } from './budget.schema';

export { DocIdSchema, IdemKeySchema };

// SPEC §5-2: POST /api/ai/tokens/refund-requests 입력 스키마
export const RefundRequestBodySchema = z
  .object({
    lot_id: DocIdSchema,
    idempotency_key: IdemKeySchema,
  })
  .strict();

export type RefundRequestBody = z.infer<typeof RefundRequestBodySchema>;
