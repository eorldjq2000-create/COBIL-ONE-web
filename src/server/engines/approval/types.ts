import { z } from 'zod';

export const SubmitApprovalSchema = z.object({
  document_type: z.string().min(1).max(100),
  document_id: z.string().uuid(),
  amount_krw: z.union([z.string(), z.number(), z.bigint()]).transform(v => String(v)),
});

export type SubmitApprovalInput = z.infer<typeof SubmitApprovalSchema>;

export const ActApprovalSchema = z.object({
  instance_id: z.string().uuid(),
  action: z.enum(['APPROVE', 'REJECT', 'WITHDRAW']),
  comment: z.string().max(1000).optional(),
  expected_version: z.number().int().optional(),
});

export type ActApprovalInput = z.infer<typeof ActApprovalSchema>;

export type ApproverRule =
  | { type: 'MEMBER'; member_id: string }
  | { type: 'ORG_HEAD'; org_unit_level: number }
  | { type: 'ROLE'; role_code: string };

export interface DefinitionStepRow {
  id: string;
  step_no: number;
  parallel_group: string | null;
  completion_rule: 'ALL' | 'ANY' | 'QUORUM';
  quorum_count: number | null;
  approver_rule: ApproverRule;
  allow_counter_approval: boolean;
}

export interface ApprovalInstanceRow {
  id: string;
  company_id: string;
  definition_id: string;
  document_type: string;
  document_id: string;
  requester_id: string;
  status: 'DRAFT' | 'IN_PROGRESS' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
  row_version: number;
}
