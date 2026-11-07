-- 0021_approval.sql
-- 전자결재 승인선 평가 엔진 (PGR7-APR) 스키마 보강

-- 1. approver_rule jsonb 제약 조건
-- 형식: {"type":"MEMBER","member_id":uuid} | {"type":"ORG_HEAD","org_unit_level":int} | {"type":"ROLE","role_code":text}
alter table app.approval_definition_step
  add constraint approval_definition_step_approver_rule_check
  check (
    (
      approver_rule->>'type' = 'MEMBER'
      and (approver_rule->>'member_id') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    ) or (
      approver_rule->>'type' = 'ORG_HEAD'
      and (approver_rule->>'org_unit_level') ~ '^[0-9]+$'
    ) or (
      approver_rule->>'type' = 'ROLE'
      and nullif(trim(approver_rule->>'role_code'), '') is not null
    )
  );

-- 2. 병렬 그룹 지원: definition_step의 step_no 단일 유니크 제약을 (step_no, parallel_group) 복합 인덱스로 완화
alter table app.approval_definition_step
  drop constraint if exists approval_definition_step_company_id_definition_id_step_no_key;

create unique index if not exists approval_def_step_no_parallel_idx
  on app.approval_definition_step (company_id, definition_id, step_no, coalesce(parallel_group, ''));

-- 3. 조직장 및 역할 필드 지원
alter table app.org_unit
  add column if not exists head_member_id uuid;

alter table app.member
  add column if not exists role_code text;

-- 4. 결재 조회 및 인박스 인덱스
create index if not exists idx_approval_step_instance_assignee
  on app.approval_step_instance (company_id, assignee_id, status);

create index if not exists idx_approval_step_instance_inst
  on app.approval_step_instance (company_id, approval_instance_id, status);

create index if not exists idx_approval_action_inst
  on app.approval_action (company_id, approval_instance_id, occurred_at);

create index if not exists idx_approval_delegation_lookup
  on app.approval_delegation (company_id, delegator_id, status, starts_at, ends_at);
