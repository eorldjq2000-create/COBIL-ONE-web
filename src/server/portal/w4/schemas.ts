import { z } from 'zod';

export const createInviteSchema = z
  .object({
    party_id: z.string().uuid(),
    expires_at: z.string().min(1),
    email: z.string().email().optional(),
  })
  .strict();

export const acceptInviteSchema = z
  .object({
    token: z.string().min(16),
  })
  .strict();

export const portalListQuerySchema = z
  .object({
    limit: z.coerce.number().min(1).max(100).default(20),
    offset: z.coerce.number().min(0).default(0),
    status: z.string().optional(),
    from_date: z.string().optional(),
    to_date: z.string().optional(),
  })
  .strict();

export const portalOrderQuerySchema = portalListQuerySchema;
export const portalShipmentQuerySchema = portalListQuerySchema;
export const portalInvoiceQuerySchema = portalListQuerySchema;
export const portalLedgerQuerySchema = portalListQuerySchema;
