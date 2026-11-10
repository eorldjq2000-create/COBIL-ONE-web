import { z } from 'zod';
import { DocumentType, FileIds, Money, Uuid, Version } from './schema';

export const SubmitApprovalSchema = z.object({
  document_type: DocumentType,
  document_id: Uuid,
  amount_krw: Money,
  document_version: Version.optional(),
  form_data: z.record(z.string(), z.unknown()).optional(),
  attachment_ids: FileIds.optional(),
  signature_file_id: Uuid.optional(),
}).strict();

export type SubmitApprovalInput = z.infer<typeof SubmitApprovalSchema>;

export const ActApprovalSchema = z.object({
  instance_id: Uuid,
  action: z.enum(['APPROVE', 'REJECT', 'WITHDRAW']),
  comment: z.string().trim().max(1000).optional(),
  expected_version: Version.optional(),
  signature_file_id: Uuid.optional(),
}).strict();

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
  branch_id: string | null;
  condition_snapshot: unknown;
  organization_snapshot: unknown;
}
