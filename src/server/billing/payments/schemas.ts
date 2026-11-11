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
