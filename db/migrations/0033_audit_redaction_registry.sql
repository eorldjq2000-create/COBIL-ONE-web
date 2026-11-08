-- 0033_audit_redaction_registry.sql: 민감 열 단일 등록부 및 감사 로그 마스킹 강화 (F3)

-- 1. 전사 민감 열 단일 등록부 테이블 생성
create table if not exists app.audit_redaction_registry (
  table_name text not null,
  column_name text not null,
  created_at timestamptz not null default clock_timestamp(),
  primary key (table_name, column_name)
);

alter table app.audit_redaction_registry enable row level security;
revoke all on table app.audit_redaction_registry from public;

create index if not exists idx_audit_redaction_registry_table
  on app.audit_redaction_registry(table_name);

-- 2. 등록 헬퍼 함수
create or replace function app.register_audit_redaction_column(p_table text, p_column text)
returns void
language sql security definer set search_path = pg_catalog, app, pg_temp as $$
  insert into app.audit_redaction_registry (table_name, column_name)
  values (p_table, p_column)
  on conflict (table_name, column_name) do nothing;
$$;

-- 3. 초기 자원 정의(ResourceDef.hiddenColumns) 기반 시드 등록
insert into app.audit_redaction_registry (table_name, column_name) values
  ('bank_account', 'account_ciphertext'),
  ('bank_account', 'account_hmac'),
  ('bank_transaction', 'bank_account_id'),
  ('bank_transaction', 'raw_payload'),
  ('bank_transaction', 'raw_hash'),
  ('corporate_card', 'card_token'),
  ('corporate_card', 'masked_card_no'),
  ('payroll_run', 'input_snapshot'),
  ('payroll_result', 'encrypted_bank_account'),
  ('payroll_result', 'calculation_snapshot'),
  ('payroll_result_line', 'basis_snapshot'),
  ('insurance_event', 'payload_snapshot'),
  ('withholding_filing', 'input_snapshot'),
  ('withholding_filing', 'result_snapshot'),
  ('year_end_settlement', 'input_snapshot'),
  ('year_end_settlement', 'result_snapshot'),
  ('device_token', 'token'),
  ('warranty_contract', 'terms_snapshot'),
  ('employee', 'resident_id_ciphertext'),
  ('employee', 'resident_id_hmac'),
  ('employee', 'resident_id_masked'),
  ('employment_contract', 'wage_terms_ciphertext'),
  ('evaluation', 'result_snapshot'),
  ('candidate', 'name_ciphertext'),
  ('candidate', 'email_hmac'),
  ('severance_pay', 'calculation_base_json'),
  ('approval_definition', 'condition_snapshot'),
  ('approval_instance', 'organization_snapshot'),
  ('approval_instance', 'condition_snapshot'),
  ('driver', 'phone_ciphertext'),
  ('party_contact', 'email_ciphertext'),
  ('party_contact', 'phone_ciphertext'),
  ('party_bank_account', 'account_ciphertext'),
  ('party_bank_account', 'account_hmac'),
  ('crm_lead', 'normalized_email'),
  ('cost_run', 'input_snapshot'),
  ('mrp_run', 'input_snapshot'),
  ('crp_run', 'input_snapshot'),
  ('journal_line', 'bank_account_id'),
  ('tax_invoice', 'legal_snapshot'),
  ('trade_document', 'source_hash'),
  ('trade_document', 'extracted_fields'),
  ('billing_account', 'billing_email_ciphertext'),
  ('ai_interaction', 'prompt_ciphertext'),
  ('ai_interaction', 'response_ciphertext'),
  ('ai_usage_ledger', 'input_tokens'),
  ('ai_usage_ledger', 'output_tokens'),
  ('portal_principal', 'email_hmac'),
  ('portal_invite', 'token_hash'),
  ('edi_partner', 'secret_ref'),
  ('edi_acknowledgement', 'payload'),
  ('privacy_request', 'subject_email_hash')
on conflict (table_name, column_name) do nothing;

-- 4. 중첩 JSON 재귀 마스킹 헬퍼
create or replace function app.redact_audit_value(p_val jsonb, p_sensitive_cols text[]) returns jsonb
language sql stable set search_path = pg_catalog, app, pg_temp as $$
  select case
    when p_val is null then p_val
    when jsonb_typeof(p_val) = 'object' then (
      select coalesce(
        jsonb_object_agg(
          k,
          case
            when k = any(p_sensitive_cols)
              or k ~* '(^encrypted_|_encrypted$|_ciphertext$|_hmac$|_hash$|secret|password|token|private_key|api_key|account_no|account_number|resident|email|phone|rrn)'
            then '"[REDACTED]"'::jsonb
            when jsonb_typeof(v) = 'object' or jsonb_typeof(v) = 'array'
            then app.redact_audit_value(v, p_sensitive_cols)
            else v
          end
        ),
        '{}'::jsonb
      )
      from jsonb_each(p_val) as t(k, v)
    )
    when jsonb_typeof(p_val) = 'array' then (
      select coalesce(
        jsonb_agg(app.redact_audit_value(elem, p_sensitive_cols)),
        '[]'::jsonb
      )
      from jsonb_array_elements(p_val) as elem
    )
    else p_val
  end;
$$;

-- 5. 테이블별 등록부 기반 감사 마스킹 함수
create or replace function app.redact_audit_jsonb(p_table text, p_data jsonb) returns jsonb
language plpgsql stable set search_path = pg_catalog, app, pg_temp as $$
declare
  v_sensitive_cols text[];
begin
  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    return p_data;
  end if;

  select coalesce(array_agg(column_name), '{}'::text[])
  into v_sensitive_cols
  from app.audit_redaction_registry
  where table_name = p_table or table_name = '*';

  return (
    select coalesce(
      jsonb_object_agg(
        key,
        case
          when key = any(v_sensitive_cols)
            or key ~* '(^encrypted_|_encrypted$|_ciphertext$|_hmac$|_hash$|secret|password|token|private_key|api_key|account_no|account_number|resident)'
          then '"[REDACTED]"'::jsonb
          when jsonb_typeof(value) = 'object' or jsonb_typeof(value) = 'array'
          then app.redact_audit_value(value, v_sensitive_cols)
          else value
        end
      ),
      '{}'::jsonb
    )
    from jsonb_each(p_data)
  );
end;
$$;

-- 단일 인수 하위 호환 오버로드
create or replace function app.redact_audit_jsonb(p_data jsonb) returns jsonb
language sql stable set search_path = pg_catalog, app, pg_temp as $$
  select app.redact_audit_jsonb('*', p_data);
$$;

-- 6. 감사 트리거 함수 재정의: tg_table_name 전달하여 테이블별 등록부 마스킹 수행
create or replace function app.record_audit_event() returns trigger
language plpgsql security definer set search_path = pg_catalog, app, pg_temp as $$
declare
  v_req_id uuid;
  v_actor_id uuid;
  v_impersonator_id uuid;
  v_cid uuid;
  v_res_id uuid;
  v_before jsonb := null;
  v_after jsonb := null;
  v_summary jsonb;
begin
  v_req_id := app.current_request_id();
  v_actor_id := app.current_actor_id();
  v_impersonator_id := nullif(current_setting('app.impersonator_id', true), '')::uuid;

  if tg_op = 'INSERT' then
    v_cid := new.company_id;
    v_res_id := new.id;
    v_after := app.redact_audit_jsonb(tg_table_name, to_jsonb(new));
  elsif tg_op = 'UPDATE' then
    v_cid := new.company_id;
    v_res_id := new.id;
    v_before := app.redact_audit_jsonb(tg_table_name, to_jsonb(old));
    v_after := app.redact_audit_jsonb(tg_table_name, to_jsonb(new));
  elsif tg_op = 'DELETE' then
    v_cid := old.company_id;
    v_res_id := old.id;
    v_before := app.redact_audit_jsonb(tg_table_name, to_jsonb(old));
  end if;

  if v_req_id is null then
    v_req_id := app.uuidv7();
  end if;

  v_summary := jsonb_build_object(
    'table', tg_table_name,
    'op', tg_op,
    'before', v_before,
    'after', v_after
  );

  insert into app.audit_event (
    company_id,
    actor_id,
    impersonator_id,
    action,
    resource_type,
    resource_id,
    request_id,
    occurred_at,
    diff_summary
  ) values (
    v_cid,
    v_actor_id,
    v_impersonator_id,
    tg_op,
    tg_table_name,
    v_res_id,
    v_req_id,
    clock_timestamp(),
    v_summary
  );

  return coalesce(new, old);
end;
$$;

-- 7. 0030 보안 규칙 준수: 신규 함수 PUBLIC 실행 권한 차단
revoke execute on function app.register_audit_redaction_column(text, text) from public;
revoke execute on function app.redact_audit_value(jsonb, text[]) from public;
revoke execute on function app.redact_audit_jsonb(text, jsonb) from public;
revoke execute on function app.redact_audit_jsonb(jsonb) from public;
revoke execute on function app.record_audit_event() from public;

