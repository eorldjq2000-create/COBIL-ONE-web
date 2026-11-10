import { z } from 'zod';
import { ALLOWED_SETTING_KEYS } from './types';
import { ApprovalPolicyValueSchema } from './approvalPolicySchema';

export const UpdateSettingSchema = z
  .object({
    setting_key: z.enum(ALLOWED_SETTING_KEYS, {
      message: '허용되지 않은 설정 키입니다',
    }),
    value: z.unknown(),
    effective_from: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.setting_key === 'approval_policy') {
      const parsed = ApprovalPolicyValueSchema.safeParse(data.value);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          ctx.addIssue({
            ...issue,
            path: ['value', ...issue.path],
          });
        }
      }
    }
  });

export const AuditQuerySchema = z.object({
  actor_id: z.string().uuid().optional(),
  resource_type: z.string().optional(),
  action: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
  branch_id: z.string().uuid().optional(),
  q: z.string().trim().min(1).max(100).optional(),
});

export const AccessLogQuerySchema = z.object({
  actor_id: z.string().uuid().optional(),
  resource_type: z.string().optional(),
  access_type: z.string().optional(),
  from: z.string().optional(),
  to: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
});

export const CreatePrivacyRequestSchema = z.object({
  request_type: z.enum(['ACCESS', 'CORRECTION', 'DELETION', 'SUSPENSION']),
  subject_email: z.string().email().optional(),
  subject_email_hash: z.string().length(64).optional(),
  due_at: z.string().optional(),
  memo: z.string().max(1000).optional(),
}).refine(
  (data) => Boolean(data.subject_email || data.subject_email_hash),
  { message: 'subject_email 또는 subject_email_hash 중 하나는 필수입니다' }
);

export const CreateSupportTicketSchema = z.object({
  subject: z.string().min(1).max(200),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).default('MEDIUM'),
  content: z.string().min(1).max(5000),
});

export const CreateSupportCommentSchema = z.object({
  ticket_id: z.string().uuid(),
  body: z.string().min(1).max(2000),
  is_internal: z.boolean().default(false),
});

export const CreateNoticeSchema = z.object({
  title: z.string().min(1).max(200),
  body: z.string().min(1).max(5000),
  severity: z.enum(['INFO', 'WARN', 'CRITICAL']).default('INFO'),
  starts_at: z.string().optional(),
  ends_at: z.string().optional(),
});
