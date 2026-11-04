import { z } from 'zod';

export const MilestoneInputSchema = z.object({
  id: z.string().optional(),
  name: z.string().min(1, '마일스톤 이름을 입력해 주세요.'),
  target_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '날짜 형식은 YYYY-MM-DD 여야 합니다.'),
  completed: z.boolean().default(false),
});

export const CreateProjectSchema = z.object({
  action: z.literal('CREATE_PROJECT').optional(),
  project_code: z.string().optional(),
  project_name: z.string().min(1, '프로젝트명을 입력해 주세요.').max(100),
  client_id: z.string().min(1, '고객사를 선택해 주세요.'),
  client_name: z.string().min(1, '고객사명을 입력해 주세요.'),
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '시작일은 YYYY-MM-DD 형식이어야 합니다.'),
  end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, '종료일은 YYYY-MM-DD 형식이어야 합니다.'),
  budget: z.number().min(0, '예산은 0 이상이어야 합니다.').default(0),
  order_ids: z.array(z.string()).default([]),
  milestones: z.array(MilestoneInputSchema).default([]),
});

export const UpdateProjectSchema = z.object({
  action: z.literal('UPDATE_PROJECT'),
  project_id: z.string().min(1, '프로젝트 ID가 필요합니다.'),
  project_name: z.string().min(1).max(100).optional(),
  client_id: z.string().min(1).optional(),
  client_name: z.string().min(1).optional(),
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  budget: z.number().min(0).optional(),
  order_ids: z.array(z.string()).optional(),
});

export const TransitionStatusSchema = z.object({
  action: z.literal('TRANSITION_STATUS'),
  project_id: z.string().min(1, '프로젝트 ID가 필요합니다.'),
  target_status: z.enum(['PLANNING', 'IN_PROGRESS', 'ON_HOLD', 'COMPLETED', 'CANCELLED']),
  note: z.string().optional(),
});

export const UpdateMilestoneSchema = z.object({
  action: z.literal('UPDATE_MILESTONE'),
  project_id: z.string().min(1, '프로젝트 ID가 필요합니다.'),
  milestone_id: z.string().min(1, '마일스톤 ID가 필요합니다.'),
  completed: z.boolean(),
});

export const ProjectActionSchema = z.discriminatedUnion('action', [
  CreateProjectSchema.extend({ action: z.literal('CREATE_PROJECT') }),
  UpdateProjectSchema,
  TransitionStatusSchema,
  UpdateMilestoneSchema,
]);

export type CreateProjectInput = z.infer<typeof CreateProjectSchema>;
export type UpdateProjectInput = z.infer<typeof UpdateProjectSchema>;
export type TransitionStatusInput = z.infer<typeof TransitionStatusSchema>;
export type UpdateMilestoneInput = z.infer<typeof UpdateMilestoneSchema>;
export type ProjectActionInput = z.infer<typeof ProjectActionSchema>;
