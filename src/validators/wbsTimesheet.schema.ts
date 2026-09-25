import { z } from 'zod';

export const TimesheetStatusEnum = z.enum(['OPEN', 'SUBMITTED', 'APPROVED']);
export type TimesheetStatus = z.infer<typeof TimesheetStatusEnum>;

export const CreateTaskSchema = z.object({
  action: z.literal('CREATE_TASK'),
  project_id: z.string().min(1, '프로젝트 ID는 필수입니다'),
  project_name: z.string().min(1, '프로젝트명은 필수입니다'),
  task_name: z.string().trim().min(1, '과제명은 필수입니다').max(200, '과제명은 최대 200자까지 가능합니다'),
  assignee_uid: z.string().min(1, '담당자 UID는 필수입니다'),
  planned_hours: z.number().positive('계획 공수는 양수여야 합니다'),
});
export type CreateTaskInput = z.infer<typeof CreateTaskSchema>;

export const LogHoursSchema = z.object({
  action: z.literal('LOG_HOURS'),
  task_id: z.string().min(1, '작업 ID는 필수입니다'),
  hours: z
    .number()
    .min(0.5, '최소 투입 시간은 0.5시간입니다')
    .max(24, '최대 투입 시간은 24시간입니다')
    .refine((val) => Number.isInteger(val * 2), {
      message: '투입 시간은 0.5시간 단위여야 합니다',
    }),
});
export type LogHoursInput = z.infer<typeof LogHoursSchema>;

export const SubmitTaskSchema = z.object({
  action: z.literal('SUBMIT'),
  task_id: z.string().min(1, '작업 ID는 필수입니다'),
});
export type SubmitTaskInput = z.infer<typeof SubmitTaskSchema>;

export const ApproveTaskSchema = z.object({
  action: z.literal('APPROVE'),
  task_id: z.string().min(1, '작업 ID는 필수입니다'),
});
export type ApproveTaskInput = z.infer<typeof ApproveTaskSchema>;

export const WbsActionSchema = z.discriminatedUnion('action', [
  CreateTaskSchema,
  LogHoursSchema,
  SubmitTaskSchema,
  ApproveTaskSchema,
]);
export type WbsActionInput = z.infer<typeof WbsActionSchema>;
