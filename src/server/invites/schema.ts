import { z } from 'zod';

export const createInviteSchema = z.object({
  email: z.string().trim().max(254).email().transform((email) => email.toLowerCase()),
  org_unit_id: z.string().uuid().optional(),
  ttl_hours: z.number().int().min(1).max(168).optional(),
}).strict();

export const acceptInviteSchema = z.object({
  token: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
  display_name: z.string().trim().min(1).max(100),
}).strict();

export const inviteIdSchema = z.string().uuid();
export const inviteIdentitySchema = z.object({
  id: z.string().uuid(),
  email: z.string().max(254).email(),
});

export type CreateInviteInput = z.infer<typeof createInviteSchema>;
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;
