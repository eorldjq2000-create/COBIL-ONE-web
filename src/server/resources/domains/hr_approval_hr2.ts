import { z } from 'zod';
import type { ResourceDef } from '../types';
import { f, nullable, noCreate } from './hr_approval_fields';
import { afterLeaveTransition, reverseApprovedLeave } from '@/server/hr/leave/requestRules';

// 인사 2/3: 휴가·평가·채용 (도메인 지도 21절)

const leaveRequestCreate = z
  .object({
    employee_id: f.uuid(),
    leave_policy_id: f.uuid(),
    starts_on: f.date(),
    ends_on: f.date(),
    units: f.num(10, 4),
  })
  .strict();

export const leaveRequestsResource: ResourceDef = {
  name: 'leave-requests',
  table: 'leave_request',
  resourceType: 'leave_request',
  createSchema: leaveRequestCreate,
  updateSchema: leaveRequestCreate
    .pick({ starts_on: true, ends_on: true, units: true })
    .partial()
    .strict(),
  listColumns: [
    'document_no',
    'employee_id',
    'leave_policy_id',
    'starts_on',
    'ends_on',
    'units',
  ],
  filters: ['employee_id', 'leave_policy_id', 'status', 'starts_on'],
  documentType: 'LR',
  docDateColumn: 'starts_on',
  initialStatus: 'DRAFT',
  transitions: {
    DRAFT: ['SUBMITTED'],
    SUBMITTED: ['APPROVED', 'REJECTED', 'CANCELLED'],
  },
  editableStatuses: ['DRAFT'],
  cancellable: true,
  afterTransition: (ctx, row, _from, to) => afterLeaveTransition(ctx.client, ctx.companyId, row.id, to),
  beforeCancel: (ctx, id) => reverseApprovedLeave(ctx.client, ctx.companyId, id, ctx.input.reason),
};

// 휴가 잔액은 추가 전용 원장 합계다. 정정행으로만 보정하므로 읽기 전용.
export const leaveLedgersResource: ResourceDef = {
  name: 'leave-ledgers',
  table: 'leave_ledger',
  resourceType: 'leave_ledger',
  readOnly: true,
  createSchema: noCreate,
  listColumns: ['employee_id', 'leave_policy_id', 'event_date', 'units', 'event_type', 'source_type', 'reversal_of_id', 'reason'],
  filters: ['employee_id', 'leave_policy_id', 'event_date', 'source_id'],
  cancellable: false,
};

const cycleCreate = z.object({ name: f.rtext(200), starts_on: f.date(), ends_on: f.date() }).strict();

export const evaluationCyclesResource: ResourceDef = {
  name: 'evaluation-cycles',
  table: 'evaluation_cycle',
  resourceType: 'evaluation_cycle',
  createSchema: cycleCreate,
  updateSchema: cycleCreate.partial().strict(),
  listColumns: ['name', 'starts_on', 'ends_on'],
  filters: ['status', 'starts_on'],
  initialStatus: 'ACTIVE',
  transitions: { ACTIVE: ['CLOSED'] },
  cancellable: true,
};

const evaluationCreate = z.object({
  cycle_id: f.uuid(),
  employee_id: f.uuid(),
  evaluator_id: f.uuid(),
  score: nullable(f.num(10, 4)),
  result_snapshot: nullable(f.rec()),
  achievement_score: nullable(f.num(5, 2)), competency_score: nullable(f.num(5, 2)),
  evaluator_type: nullable(z.enum(['SELF', 'MANAGER', 'EXECUTIVE', 'PEER'])),
  self_score: nullable(f.num(5, 2)), manager_score: nullable(f.num(5, 2)),
  executive_score: nullable(f.num(5, 2)), weighted_total_score: nullable(f.num(5, 2)),
  grade: nullable(z.enum(['S', 'A', 'B', 'C', 'D'])),
  mbo_status: nullable(z.enum(['SELF_PENDING', 'MANAGER_PENDING', 'EXECUTIVE_PENDING', 'COMPLETED'])),
}).strict();
export const evaluationsResource: ResourceDef = {
  name: 'evaluations',
  table: 'evaluation',
  resourceType: 'evaluation',
  // 평가 결과 스냅숏에는 개인 평가 내용이 들어갈 수 있어 응답에서 숨긴다.
  hiddenColumns: ['result_snapshot'],
  createSchema: evaluationCreate,
  updateSchema: evaluationCreate
    .omit({ cycle_id: true, employee_id: true, evaluator_id: true })
    .partial()
    .strict(),
  listColumns: [
    'cycle_id', 'employee_id', 'evaluator_id', 'score', 'achievement_score', 'competency_score',
    'evaluator_type', 'self_score', 'manager_score', 'executive_score', 'weighted_total_score', 'grade', 'mbo_status',
  ],
  filters: ['cycle_id', 'employee_id', 'status', 'evaluator_type', 'mbo_status'],
  initialStatus: 'DRAFT',
  transitions: {
    DRAFT: ['IN_REVIEW'],
    IN_REVIEW: ['FINALIZED'],
  },
  editableStatuses: ['DRAFT'],
  cancellable: true,
  afterTransition: (ctx, row, _from, to) => afterLeaveTransition(ctx.client, ctx.companyId, row.id, to),
  beforeCancel: (ctx, id) => reverseApprovedLeave(ctx.client, ctx.companyId, id, ctx.input.reason),
};

const postingCreate = z
  .object({
    posting_no: f.rtext(50),
    title: f.rtext(200),
    opened_on: f.date(),
    closes_on: nullable(f.date()),
    privacy_notice_version: f.rtext(50),
  })
  .strict();

export const jobPostingsResource: ResourceDef = {
  name: 'job-postings',
  table: 'job_posting',
  resourceType: 'job_posting',
  createSchema: postingCreate,
  updateSchema: postingCreate.omit({ posting_no: true }).partial().strict(),
  listColumns: [
    'posting_no',
    'title',
    'opened_on',
    'closes_on',
    'privacy_notice_version',
  ],
  filters: ['posting_no', 'status', 'opened_on'],
  cancellable: true,
};

// 지원자 이름은 NOT NULL 암호문(bytea)이라 이 장치로는 만들 수 없다 → 읽기 전용.
export const candidatesResource: ResourceDef = {
  name: 'candidates',
  table: 'candidate',
  resourceType: 'candidate',
  readOnly: true,
  requireMfa: true,
  hiddenColumns: ['name_ciphertext', 'email_hmac'],
  createSchema: noCreate,
  listColumns: ['contact_masked', 'consented_at', 'retention_until'],
  filters: ['status'],
  cancellable: false,
};

const applicationCreate = z
  .object({
    job_posting_id: f.uuid(),
    candidate_id: f.uuid(),
    applied_at: f.ts(),
  })
  .strict();

export const applicationsResource: ResourceDef = {
  name: 'applications',
  table: 'application',
  resourceType: 'application',
  createSchema: applicationCreate,
  updateSchema: applicationCreate.pick({ applied_at: true }).partial().strict(),
  listColumns: ['job_posting_id', 'candidate_id', 'applied_at', 'status'],
  filters: ['job_posting_id', 'candidate_id', 'status'],
  initialStatus: 'APPLIED',
  transitions: {
    APPLIED: ['SCREENING'],
    SCREENING: ['INTERVIEW'],
    INTERVIEW: ['OFFERED'],
    OFFERED: ['HIRED', 'REJECTED', 'WITHDRAWN'],
  },
  editableStatuses: ['APPLIED'],
  cancellable: true,
};

export const hrLeaveRecruitResources: ResourceDef[] = [
  leaveRequestsResource,
  leaveLedgersResource,
  evaluationCyclesResource,
  evaluationsResource,
  jobPostingsResource,
  candidatesResource,
  applicationsResource,
];
