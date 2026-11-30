import { z } from 'zod';

export const permissionSchema = z.object({
  action: z.string(), resource: z.string(),
  scope: z.enum(['COMPANY', 'BRANCH', 'ORG', 'SELF']), scopeId: z.uuid().nullable(),
});
export type ProfilePermission = z.infer<typeof permissionSchema>;

export const profileSettingsSchema = z.object({
  company_logo: z.string().nullable().optional(),
  stamp_url: z.string().nullable().optional(),
  companyDefaultWriteRank: z.number().int().nonnegative().nullable().optional(),
  rankPermissionMatrix: z.record(z.string(), z.record(z.string(), z.boolean())).nullable().optional(),
  autoJournalAsDraft: z.boolean().optional(),
});

export const subscriptionSchema = z.object({
  id: z.uuid(), status: z.enum(['TRIAL', 'ACTIVE', 'PAST_DUE', 'SUSPENDED', 'CANCELLED', 'EXPIRED']),
  planCode: z.string(), planVersionId: z.uuid().optional(), startsOn: z.iso.date(), endsOn: z.iso.date().nullable(),
  paymentStatus: z.string().nullable(), maxStaff: z.number().nonnegative().nullable(),
  maxLists: z.number().nonnegative().nullable(),
  modules: z.record(z.string(), z.object({
    status: z.enum(['ACTIVE', 'EXPIRED', 'INACTIVE', 'TRIAL']), expiresAt: z.string().nullable(),
  })),
});

export const companyProfileSchema = z.object({
  company: z.object({ id: z.uuid(), code: z.string(), name: z.string(), status: z.string() }),
  member: z.object({ id: z.uuid(), name: z.string(), status: z.string() }),
  grade: z.object({ code: z.string(), name: z.string(), rank: z.number().int() }).nullable(),
  employee: z.object({ id: z.uuid(), code: z.string(), branchId: z.uuid().nullable() }).nullable(),
  companyWide: z.boolean(), seatAssigned: z.boolean().default(false),
  branches: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string() })),
  permissions: z.array(permissionSchema), subscription: subscriptionSchema.nullable(),
  aiTokenBalance: z.number().int(), settings: profileSettingsSchema,
});
export type CompanyProfile = z.infer<typeof companyProfileSchema>;

export const meSchema = z.object({
  authUserId: z.uuid(), isPlatformOperator: z.boolean(), operatorMfaOk: z.boolean(),
  aal: z.enum(['aal1', 'aal2']), requiresMfa: z.boolean(),
  memberships: z.array(z.object({
    companyId: z.uuid(), memberId: z.uuid(), membershipId: z.uuid(), status: z.string(),
    validFrom: z.iso.date(), validTo: z.iso.date().nullable(),
  })),
  companies: z.array(z.object({ id: z.uuid(), code: z.string(), name: z.string(), memberId: z.uuid() })),
  currentCompanyId: z.uuid().nullable(), profile: companyProfileSchema.nullable(),
});
export type MeProfile = z.infer<typeof meSchema>;
