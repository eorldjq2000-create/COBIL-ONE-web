import { z } from 'zod';
import { acceptInviteSchema } from '@/server/invites/schema';

export const consentSchema = z.object({
  agree_terms: z.literal(true), agree_privacy: z.literal(true), agree_marketing: z.boolean(),
  license_code: z.string().trim().min(4).max(64).optional(),
});
export const companyOnboardingSchema = consentSchema.extend({
  company_name: z.string().trim().min(1).max(200), display_name: z.string().trim().min(1).max(100),
  agree_dpa: z.literal(true),
}).strict();
export const joinOnboardingSchema = consentSchema.extend({
  ...acceptInviteSchema.shape,
  company_code: z.string().trim().min(1).max(100).optional(),
}).strict();
export const onboardingKeySchema = z.uuid();
export type CompanyOnboardingInput = z.infer<typeof companyOnboardingSchema>;
export type JoinOnboardingInput = z.infer<typeof joinOnboardingSchema>;
