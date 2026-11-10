import { z } from 'zod';

export const ApprovalSignPolicyModeSchema = z.enum([
  'FLEXIBLE',
  'STAMP_ONLY',
  'SIGNATURE_REQUIRED',
  'AMOUNT_THRESHOLD',
]);

export const ApprovalPolicyValueSchema = z
  .object({
    signPolicyMode: ApprovalSignPolicyModeSchema,
    thresholdAmount: z.number().int().min(0).max(10_000_000_000_000),
    allowDrafterAutoStamp: z.boolean(),
    requireCommentOnReject: z.boolean(),
    form_policies: z
      .record(z.string().min(1).max(100), ApprovalSignPolicyModeSchema)
      .refine((o) => Object.keys(o).length <= 100)
      .optional(),
  })
  .strict();

export type ApprovalPolicyValue = z.infer<typeof ApprovalPolicyValueSchema>;
