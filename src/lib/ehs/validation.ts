import { z } from 'zod';

export const attachmentSchema = z.object({
  name: z.string().min(1),
  url: z.string().min(1),
  uploaded_at: z.string().optional(),
});

export const createRiskSchema = z.object({
  workplace: z.string().min(1, '작업장명을 입력하세요.'),
  risk_factor: z.string().min(1, '위험요인을 입력하세요.'),
  severity: z.number().int().min(1).max(5),
  probability: z.number().int().min(1).max(5),
  countermeasure: z.string().default(''),
  countermeasure_status: z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED']).default('PENDING'),
  action_due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD 형식이어야 합니다.'),
  reassessment_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD 형식이어야 합니다.'),
  branch_uid: z.string().optional(),
  attachments: z.array(attachmentSchema).optional(),
});

export const updateRiskSchema = z.object({
  workplace: z.string().min(1).optional(),
  risk_factor: z.string().min(1).optional(),
  severity: z.number().int().min(1).max(5).optional(),
  probability: z.number().int().min(1).max(5).optional(),
  countermeasure: z.string().optional(),
  countermeasure_status: z.enum(['PENDING', 'IN_PROGRESS', 'COMPLETED']).optional(),
  action_due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  reassessment_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  status: z.enum(['DRAFT', 'ASSESSED', 'ACTION_REQUIRED', 'IMPROVED', 'CLOSED']).optional(),
  attachments: z.array(attachmentSchema).optional(),
  comment: z.string().optional(),
});

export const inspectionChecklistItemSchema = z.object({
  id: z.string().min(1),
  item: z.string().min(1),
  pass: z.boolean(),
  note: z.string().optional(),
});

export const createInspectionSchema = z.object({
  title: z.string().min(1, '점검명을 입력하세요.'),
  inspection_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD 형식이어야 합니다.'),
  inspection_type: z.enum(['REGULAR', 'SPECIAL', 'DAILY', 'SEASONAL']),
  target_area: z.string().min(1, '점검구역을 입력하세요.'),
  checklist: z.array(inspectionChecklistItemSchema).default([]),
  result: z.enum(['PASS', 'ACTION_NEEDED', 'FAIL']).default('PASS'),
  action_required_note: z.string().optional(),
  branch_uid: z.string().optional(),
  attachments: z.array(attachmentSchema).optional(),
});

export const updateInspectionSchema = z.object({
  title: z.string().min(1).optional(),
  inspection_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  inspection_type: z.enum(['REGULAR', 'SPECIAL', 'DAILY', 'SEASONAL']).optional(),
  target_area: z.string().min(1).optional(),
  checklist: z.array(inspectionChecklistItemSchema).optional(),
  result: z.enum(['PASS', 'ACTION_NEEDED', 'FAIL']).optional(),
  action_required_note: z.string().optional(),
  status: z.enum(['SCHEDULED', 'COMPLETED', 'ACTION_PENDING', 'ACTION_RESOLVED']).optional(),
  attachments: z.array(attachmentSchema).optional(),
  comment: z.string().optional(),
});

export const createIncidentSchema = z.object({
  title: z.string().min(1, '사고명을 입력하세요.'),
  incident_date: z.string().min(10, '사고 발생일시를 입력하세요.'),
  incident_type: z.enum(['NEAR_MISS', 'MINOR', 'SERIOUS', 'FATAL']),
  location: z.string().min(1, '발생장소를 입력하세요.'),
  description: z.string().min(1, '사고경위를 입력하세요.'),
  immediate_action: z.string().default(''),
  root_cause: z.string().optional(),
  recurrence_prevention: z.string().optional(),
  branch_uid: z.string().optional(),
  attachments: z.array(attachmentSchema).optional(),
});

export const updateIncidentSchema = z.object({
  title: z.string().min(1).optional(),
  incident_date: z.string().optional(),
  incident_type: z.enum(['NEAR_MISS', 'MINOR', 'SERIOUS', 'FATAL']).optional(),
  location: z.string().min(1).optional(),
  description: z.string().min(1).optional(),
  immediate_action: z.string().optional(),
  root_cause: z.string().optional(),
  recurrence_prevention: z.string().optional(),
  status: z.enum(['REPORTED', 'INVESTIGATING', 'ACTION_IN_PROGRESS', 'RESOLVED', 'CLOSED']).optional(),
  attachments: z.array(attachmentSchema).optional(),
  comment: z.string().optional(),
});

export const reviewChecklistItemSchema = z.object({
  item: z.string().min(1),
  checked: z.boolean(),
  note: z.string().optional(),
});

export const createReviewSchema = z.object({
  target_period: z.string().min(1, '대상 반기를 입력하세요.'),
  review_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'YYYY-MM-DD 형식이어야 합니다.'),
  summary: z.string().min(1, '점검 요약을 입력하세요.'),
  checklist: z.array(reviewChecklistItemSchema).default([]),
  budget_executed_amount: z.number().int().nonnegative().optional(),
  accounting_voucher_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  branch_uid: z.string().optional(),
  attachments: z.array(attachmentSchema).optional(),
});

export const updateReviewSchema = z.object({
  target_period: z.string().min(1).optional(),
  review_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  summary: z.string().min(1).optional(),
  checklist: z.array(reviewChecklistItemSchema).optional(),
  budget_executed_amount: z.number().int().nonnegative().optional(),
  accounting_voucher_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  status: z.enum(['DRAFT', 'SUBMITTED', 'APPROVED', 'SIGNED']).optional(),
  attachments: z.array(attachmentSchema).optional(),
  comment: z.string().optional(),
});

export const signReviewSchema = z.object({
  statement: z.string().min(1, '서명 확인 문구를 입력하세요.'),
  budget_executed_amount: z.number().int().nonnegative().optional(),
  accounting_voucher_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});
