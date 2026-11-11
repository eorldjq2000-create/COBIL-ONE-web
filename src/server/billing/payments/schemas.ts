import { z } from 'zod';
import { quoteInputSchema } from '@/server/billing/schemas';

export const preparePaymentSchema = quoteInputSchema;
export const verifyPaymentSchema = z.object({ paymentId: z.string().min(1).max(100) }).strict();
export const portoneWebhookSchema = z
  .object({
    type: z.string(),
    data: z.object({ paymentId: z.string().min(1).max(100) }).passthrough(),
  })
  .passthrough();
export const PAYMENT_PROVIDER = 'PORTONE';
export const PAYMENT_TTL_MINUTES = 30;

export const PENDING_FINAL_GRACE_HOURS = 24;
export const RECONCILE_MIN_AGE_MINUTES = 10;
export const RECONCILE_MAX_AGE_DAYS = 7;
export const RECONCILE_BATCH_LIMIT = 1000;

