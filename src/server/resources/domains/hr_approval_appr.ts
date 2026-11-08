import { z } from 'zod';
import type { ResourceDef } from '../types';
import { f, nullable, withDefault, noCreate } from './hr_approval_fields';

// 결재 (도메인 지도 23절)

const definitionCreate = z
  .object({
    code: f.rtext(50),
    version_no: f.int(1),
    document_type: f.rtext(50),
    condition_snapshot: withDefault(f.rec()),
  })
  .strict();

// 정의는 버전 행으로 관리한다(변경 = 새 version_no). 진행 중 결재선을 바꾸지 않도록 수정 스키마 없음.
export const approvalDefinitionsResource: ResourceDef = {
  name: 'approval-definitions',
  table: 'approval_definition',
  resourceType: 'approval_definition',
  readOnly: true,
  hiddenColumns: ['condition_snapshot'],
  createSchema: definitionCreate,
  listColumns: ['code', 'version_no', 'document_type'],
  filters: ['code', 'document_type', 'status'],
  cancellable: false,
};

export const approvalDefinitionStepsResource: ResourceDef = {
  name: 'approval-definition-steps',
  table: 'approval_definition_step',
  resourceType: 'approval_definition_step',
  readOnly: true,
  hiddenColumns: ['approver_rule'],
  createSchema: z
    .object({
      definition_id: f.uuid(),
      step_no: f.int(1),
      parallel_group: nullable(f.text(100)),
      completion_rule: withDefault(z.enum(['ALL', 'ANY', 'QUORUM'])),
      quorum_count: nullable(f.int(1)),
      approver_rule: f.rec(),
      allow_counter_approval: withDefault(f.bool()),
    })
    .strict(),
  listColumns: [
    'definition_id',
    'step_no',
    'parallel_group',
    'completion_rule',
    'quorum_count',
    'allow_counter_approval',
  ],
  filters: ['definition_id', 'completion_rule'],
  cancellable: false,
};

const instanceCreate = z
  .object({
    definition_id: f.uuid(),
    document_type: f.rtext(50),
    document_id: f.uuid(),
    requester_id: f.uuid(),
    organization_snapshot: f.rec(),
    condition_snapshot: f.rec(),
  })
  .strict();

// 조직·조건 스냅숏은 DRAFT 에서만 다시 뜰 수 있다(editableStatuses). 응답에는 싣지 않는다.
export const approvalInstancesResource: ResourceDef = {
  name: 'approval-instances',
  table: 'approval_instance',
  resourceType: 'approval_instance',
  readOnly: true,
  hiddenColumns: ['organization_snapshot', 'condition_snapshot'],
  createSchema: instanceCreate,
  updateSchema: instanceCreate
    .pick({ organization_snapshot: true, condition_snapshot: true })
    .partial()
    .strict(),
  listColumns: ['definition_id', 'document_type', 'document_id', 'requester_id'],
  filters: ['definition_id', 'document_type', 'document_id', 'status'],
  initialStatus: 'DRAFT',
  transitions: {},
  editableStatuses: ['DRAFT'],
  cancellable: false,
};

// 결재 인스턴스(APPROVED 포함)의 하위 행이라 범용 장치가 부모 상태를 못 보므로 읽기 전용.
export const approvalStepInstancesResource: ResourceDef = {
  name: 'approval-step-instances',
  table: 'approval_step_instance',
  resourceType: 'approval_step_instance',
  readOnly: true,
  createSchema: noCreate,
  listColumns: [
    'approval_instance_id',
    'definition_step_id',
    'assignee_id',
    'delegated_from_id',
    'activated_at',
    'completed_at',
  ],
  filters: ['approval_instance_id', 'assignee_id', 'status'],
  initialStatus: 'WAITING',
  transitions: {
    WAITING: ['ACTIVE'],
    ACTIVE: ['APPROVED', 'REJECTED', 'SKIPPED', 'DELEGATED'],
  },
  cancellable: false,
};

// 결재 행위는 append-only(수정·삭제 금지 트리거) → 읽기 전용.
export const approvalActionsResource: ResourceDef = {
  name: 'approval-actions',
  table: 'approval_action',
  resourceType: 'approval_action',
  hiddenColumns: ['comment'],
  readOnly: true,
  createSchema: noCreate,
  listColumns: [
    'approval_instance_id',
    'step_instance_id',
    'actor_id',
    'action',
    'channel',
    'occurred_at',
  ],
  filters: ['approval_instance_id', 'step_instance_id', 'actor_id'],
  cancellable: false,
};

const delegationCreate = z
  .object({
    delegator_id: f.uuid(),
    delegate_id: f.uuid(),
    starts_at: f.ts(),
    ends_at: f.ts(),
    resource_filter: withDefault(f.rec()),
  })
  .strict();

export const approvalDelegationsResource: ResourceDef = {
  name: 'approval-delegations',
  table: 'approval_delegation',
  resourceType: 'approval_delegation',
  readOnly: true,
  hiddenColumns: ['resource_filter'],
  createSchema: delegationCreate,
  updateSchema: delegationCreate
    .pick({ ends_at: true, resource_filter: true })
    .partial()
    .strict(),
  listColumns: ['delegator_id', 'delegate_id', 'starts_at', 'ends_at'],
  filters: ['delegator_id', 'delegate_id', 'status'],
  cancellable: false,
};

export const approvalResources: ResourceDef[] = [
  approvalDefinitionsResource,
  approvalDefinitionStepsResource,
  approvalInstancesResource,
  approvalStepInstancesResource,
  approvalActionsResource,
  approvalDelegationsResource,
];
