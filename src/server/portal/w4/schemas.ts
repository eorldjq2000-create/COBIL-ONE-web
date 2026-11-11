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

const isValidCalendarDate = (v: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(v + 'T00:00:00Z');
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};

const dateFieldSchema = z.string().refine(isValidCalendarDate, {
  message: 'Invalid calendar date',
});

export const portalSettingsSchema = z
  .object({
    show_ledger: z.boolean(),
  })
  .strict();

export const portalLedgerQuerySchema = z
  .object({
    limit: z.coerce.number().min(1).max(100).default(20),
    offset: z.coerce.number().min(0).default(0),
    status: z.string().optional(),
    from_date: z.string().optional(),
    to_date: z.string().optional(),
    from: dateFieldSchema.optional(),
    to: dateFieldSchema.optional(),
  })
  .strict()
  .refine((v) => !v.from || !v.to || v.from <= v.to, {
    message: 'from must be earlier than or equal to to',
  });
