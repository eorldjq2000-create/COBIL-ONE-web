import { z } from 'zod';
import { REQUESTABLE_LEAVE_TYPE_IDS } from '@/lib/hr/leaveTypes';

export const LeavePolicyModeSchema = z.enum(['HIRE_DATE', 'FISCAL_JAN1', 'OFF']);
export type LeavePolicyMode = z.infer<typeof LeavePolicyModeSchema>;

export const LeavePolicyUpdateSchema = z.object({
  mode: LeavePolicyModeSchema,
  preview: z.boolean().optional(),
});
export type LeavePolicyUpdateInput = z.infer<typeof LeavePolicyUpdateSchema>;

export const LeaveBalanceQuerySchema = z.object({
  uid: z.string().min(1, 'uid is required').optional(),
  asOf: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'asOf must be YYYY-MM-DD format')
    .optional(),
});
export type LeaveBalanceQueryInput = z.infer<typeof LeaveBalanceQuerySchema>;

export const LeaveBucketSchema = z.enum(['ANNUAL', 'MONTHLY']);
export type LeaveBucket = z.infer<typeof LeaveBucketSchema>;

export const LeaveAdjustSchema = z.object({
  uid: z.string().min(1, '대상 직원 uid는 필수입니다'),
  bucket: LeaveBucketSchema,
  hours: z
    .number()
    .int('조정 시간은 정수여야 합니다')
    .refine((val) => val !== 0, '조정 시간은 0일 수 없습니다'),
  effective_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, '적용일은 YYYY-MM-DD 형식이어야 합니다'),
  reason: z
    .string()
    .trim()
    .min(1, '사유는 필수 입력입니다')
    .max(200, '사유는 최대 200자까지 입력 가능합니다'),
});
export type LeaveAdjustInput = z.infer<typeof LeaveAdjustSchema>;

export const LeaveRequestSchema = z.object({
  type: z.enum(REQUESTABLE_LEAVE_TYPE_IDS as [string, ...string[]]),
  start_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, '시작일은 YYYY-MM-DD 형식이어야 합니다'),
  end_date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, '종료일은 YYYY-MM-DD 형식이어야 합니다'),
  reason: z.string().trim().max(500).optional(),
  leave_hours: z
    .number()
    .int('연차 시간은 정수여야 합니다')
    .min(1, '최소 1시간 이상이어야 합니다')
    .max(8, '최대 8시간까지 가능합니다')
    .optional(),
  dry_run: z.boolean().optional(),
});
export type LeaveRequestInput = z.infer<typeof LeaveRequestSchema>;
