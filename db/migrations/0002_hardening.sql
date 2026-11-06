-- ==============================================================================
-- 0002_hardening.sql: 코덱스 적대 검수 보완 (치명 3, 높음 7)
-- ==============================================================================

-- 1. 함수 실행 권한 회수 및 cobil_app 대상 명시적 부여
revoke execute on all functions in schema app, public from public;
alter default privileges in schema app revoke execute on routines from public;
alter default privileges in schema public revoke execute on routines from public;

grant execute on function app.uuidv7() to cobil_app;
grant execute on function public.gen_random_bytes(integer) to cobil_app;
grant execute on function app.begin_request(uuid, uuid, uuid) to cobil_app;
grant execute on function app.begin_impersonation(uuid) to cobil_app;
grant execute on function app.current_company_id() to cobil_app;
grant execute on function app.current_actor_id() to cobil_app;
grant execute on function app.current_request_id() to cobil_app;
grant execute on function app.current_allowed_branch_ids() to cobil_app;
grant execute on function app.current_company_wide() to cobil_app;
grant execute on function app.can(uuid, text, jsonb) to cobil_app;
grant execute on function app.manage_membership(text, uuid, uuid, uuid, text, date, date, uuid) to cobil_app;
grant execute on function app.manage_permission(text, uuid, uuid, text, text, text, uuid, uuid) to cobil_app;
grant execute on function app.manage_company_setting(text, uuid, text, jsonb, uuid) to cobil_app;

-- 트리거 함수 및 헬퍼를 소유자 권한(SECURITY DEFINER)으로 동작하도록 설정
alter function app.uuidv7() security definer set search_path = app, public, pg_temp;
alter function app.enforce_scope_company() security definer set search_path = app, pg_temp;
alter function app.touch_audit_columns() security definer set search_path = app, pg_temp;
alter function app.record_audit_event() security definer set search_path = app, pg_temp;
alter function app.guard_module_closing_lock() security definer set search_path = app, pg_temp;
alter function app.guard_open_accounting_period() security definer set search_path = app, pg_temp;
alter function app.protect_posted_journal() security definer set search_path = app, pg_temp;
alter function app.check_journal_balanced(uuid) security definer set search_path = app, pg_temp;
alter function app.assert_journal_entry_balanced() security definer set search_path = app, pg_temp;
alter function app.assert_journal_line_balanced() security definer set search_path = app, pg_temp;
alter function app.guard_tax_invoice_lifecycle() security definer set search_path = app, pg_temp;
alter function app.guard_payroll_run_lifecycle() security definer set search_path = app, pg_temp;
alter function app.guard_payroll_result_immutability() security definer set search_path = app, pg_temp;
alter function app.guard_payroll_result_line_immutability() security definer set search_path = app, pg_temp;
alter function app.protect_posted_stock() security definer set search_path = app, pg_temp;
alter function app.reject_mutation() security definer set search_path = app, pg_temp;

-- 2. app.can() 권한 검사 함수 강화 (와일드카드 및 관리 권한 정합)
create or replace function app.can(actor uuid, action_name text, resource jsonb)
returns boolean language sql stable security definer set search_path = app, pg_temp as $$
  select actor is not null
     and actor = app.current_actor_id()
     and exists (
       select 1 from app.permission_grant g
       where g.company_id = app.current_company_id() and g.member_id = actor
         and (
           g.action = '*'
           or g.action = 'admin'
           or g.action = action_name
           or (g.action = 'manage' and action_name in ('manage', 'read', 'write', 'create', 'update', 'delete', 'grant', 'revoke', 'set', 'cancel'))
         )
         and (
           g.resource_type = '*'
           or g.resource_type = coalesce(resource->>'type', '')
           or coalesce(resource->>'type', '') = ''
         )
         and g.valid_from <= clock_timestamp() and (g.valid_to is null or g.valid_to > clock_timestamp())
         and g.cancelled_at is null
         and (
           g.scope_type = 'COMPANY'
           or (g.scope_type = 'BRANCH' and g.scope_id = (resource->>'branch_id')::uuid)
           or (g.scope_type = 'ORG' and g.scope_id = (resource->>'org_unit_id')::uuid)
           or (g.scope_type = 'SELF' and actor = (resource->>'owner_id')::uuid)
         )
     );
$$;

-- 3. 관리 함수 컨텍스트 및 관리 권한 검사 강제 (manage_membership, manage_permission, manage_company_setting)
create or replace function app.manage_membership(
  p_action text,
  p_member_id uuid,
  p_company_id uuid,
  p_org_unit_id uuid default null,
  p_status text default 'ACTIVE',
  p_valid_from date default current_date,
  p_valid_to date default null,
  p_membership_id uuid default null
) returns uuid
language plpgsql security definer set search_path = app, pg_temp as $$
declare
  v_id uuid;
  v_cur_cid uuid;
  v_cur_actor uuid;
begin
  v_cur_cid := app.current_company_id();
  v_cur_actor := app.current_actor_id();

  if v_cur_cid is null or v_cur_actor is null or v_cur_cid != p_company_id then
    raise exception '요청 컨텍스트가 없거나 회사가 일치하지 않습니다 (company: %, context: %)', p_company_id, v_cur_cid;
  end if;

  if not app.can(v_cur_actor, 'manage', jsonb_build_object('type', 'membership'))
     and not app.can(v_cur_actor, 'admin', jsonb_build_object('type', 'membership'))
     and not app.can(v_cur_actor, '*', jsonb_build_object('type', 'membership')) then
    raise exception '멤버십 관리 권한이 없습니다 (actor: %, company: %)', v_cur_actor, p_company_id;
  end if;

  if p_action = 'CREATE' then
    v_id := coalesce(p_membership_id, app.uuidv7());
    insert into app.membership (id, company_id, member_id, org_unit_id, valid_from, valid_to, status)
    values (v_id, p_company_id, p_member_id, p_org_unit_id, p_valid_from, p_valid_to, p_status);
    return v_id;
  elsif p_action = 'UPDATE' then
    update app.membership
    set status = p_status,
        valid_to = p_valid_to,
        org_unit_id = coalesce(p_org_unit_id, org_unit_id),
        updated_at = clock_timestamp()
    where id = p_membership_id and company_id = p_company_id;
    return p_membership_id;
  else
    raise exception '지원하지 않는 멤버십 관리 액션입니다: %', p_action;
  end if;
end; $$;

create or replace function app.manage_permission(
  p_action text,
  p_company_id uuid,
  p_member_id uuid,
  p_action_name text,
  p_resource_type text,
  p_scope_type text,
  p_scope_id uuid default null,
  p_grant_id uuid default null
) returns uuid
language plpgsql security definer set search_path = app, pg_temp as $$
declare
  v_id uuid;
  v_cur_cid uuid;
  v_cur_actor uuid;
begin
  v_cur_cid := app.current_company_id();
  v_cur_actor := app.current_actor_id();

  if v_cur_cid is null or v_cur_actor is null or v_cur_cid != p_company_id then
    raise exception '요청 컨텍스트가 없거나 회사가 일치하지 않습니다 (company: %, context: %)', p_company_id, v_cur_cid;
  end if;

  if not app.can(v_cur_actor, 'manage', jsonb_build_object('type', 'permission'))
     and not app.can(v_cur_actor, 'admin', jsonb_build_object('type', 'permission'))
     and not app.can(v_cur_actor, '*', jsonb_build_object('type', 'permission')) then
    raise exception '권한 관리 권한이 없습니다 (actor: %, company: %)', v_cur_actor, p_company_id;
  end if;

  if p_action = 'GRANT' then
    v_id := coalesce(p_grant_id, app.uuidv7());
    insert into app.permission_grant (id, company_id, member_id, action, resource_type, scope_type, scope_id, valid_from)
    values (v_id, p_company_id, p_member_id, p_action_name, p_resource_type, p_scope_type, p_scope_id, clock_timestamp());
    return v_id;
  elsif p_action = 'REVOKE' then
    update app.permission_grant
    set cancelled_at = clock_timestamp(),
        valid_to = clock_timestamp()
    where id = p_grant_id and company_id = p_company_id;
    return p_grant_id;
  else
    raise exception '지원하지 않는 권한 관리 액션입니다: %', p_action;
  end if;
end; $$;

create or replace function app.manage_company_setting(
  p_action text,
  p_company_id uuid,
  p_setting_key text,
  p_value jsonb,
  p_setting_id uuid default null
) returns uuid
language plpgsql security definer set search_path = app, pg_temp as $$
declare
  v_id uuid;
  v_cur_cid uuid;
  v_cur_actor uuid;
begin
  v_cur_cid := app.current_company_id();
  v_cur_actor := app.current_actor_id();

  if v_cur_cid is null or v_cur_actor is null or v_cur_cid != p_company_id then
    raise exception '요청 컨텍스트가 없거나 회사가 일치하지 않습니다 (company: %, context: %)', p_company_id, v_cur_cid;
  end if;

  if not app.can(v_cur_actor, 'manage', jsonb_build_object('type', 'company_setting'))
     and not app.can(v_cur_actor, 'admin', jsonb_build_object('type', 'company_setting'))
     and not app.can(v_cur_actor, '*', jsonb_build_object('type', 'company_setting')) then
    raise exception '회사 설정 관리 권한이 없습니다 (actor: %, company: %)', v_cur_actor, p_company_id;
  end if;

  if p_action = 'SET' then
    v_id := coalesce(p_setting_id, app.uuidv7());
    insert into app.company_setting (id, company_id, setting_key, value, effective_from)
    values (v_id, p_company_id, p_setting_key, p_value, clock_timestamp());
    return v_id;
  elsif p_action = 'CANCEL' then
    update app.company_setting
    set cancelled_at = clock_timestamp(),
        effective_to = clock_timestamp()
    where id = p_setting_id and company_id = p_company_id;
    return p_setting_id;
  else
    raise exception '지원하지 않는 설정 관리 액션입니다: %', p_action;
  end if;
end; $$;


-- 4. begin_impersonation 컬럼 매핑 수정 (target_member_id -> user_id, actor_id -> impersonator_id)
create or replace function app.begin_impersonation(p_session_id uuid) returns uuid
language plpgsql security definer set search_path = app, pg_temp as $$
declare
  v_sess record;
  v_req_id uuid;
  v_target_user_id uuid;
begin
  select s.* into v_sess
  from app.impersonation_session s
  where s.id = p_session_id
    and s.status = 'ACTIVE'
    and s.expires_at > clock_timestamp();

  if v_sess is null then
    raise exception '유효하지 않거나 만료된 대리접속 세션입니다: %', p_session_id;
  end if;

  select ms.member_id into v_target_user_id
  from app.membership ms
  where ms.id = v_sess.target_member_id and ms.company_id = v_sess.company_id;

  if v_target_user_id is null then
    raise exception '대리접속 대상 멤버십을 찾을 수 없습니다: %', v_sess.target_member_id;
  end if;

  v_req_id := app.uuidv7();
  insert into app.request_context (id, company_id, user_id, impersonator_id, impersonation_session_id)
  values (v_req_id, v_sess.company_id, v_target_user_id, v_sess.actor_id, p_session_id);

  perform set_config('app.company_id', v_sess.company_id::text, true);
  perform set_config('app.actor_id', v_target_user_id::text, true);
  perform set_config('app.impersonator_id', v_sess.actor_id::text, true);
  perform set_config('app.impersonation_session_id', p_session_id::text, true);
  perform set_config('app.request_id', v_req_id::text, true);
  perform set_config('app.ctx_verified', 'true', true);
  perform set_config('app.company_wide', 'true', true);

  return v_req_id;
end; $$;


-- 5. 확정 문서 상태 강등 방어 (세금계산서 ISSUED 불변 및 급여 FINALIZED/PAID 비가역 고정)
create or replace function app.guard_tax_invoice_lifecycle() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status in ('ISSUED', 'CANCELLED') then
      raise exception '발행(ISSUED) 또는 취소된 세금계산서는 삭제할 수 없습니다 (ID: %)', old.id;
    end if;
    return old;
  end if;

  -- 발행 시점 필수 검사
  if new.status = 'ISSUED' then
    if new.counterparty_biz_reg_no is null or trim(new.counterparty_biz_reg_no) = '' then
      raise exception '세금계산서 발행 시 거래처 사업자등록번호는 필수입니다';
    end if;
    if new.counterparty_company_name is null or trim(new.counterparty_company_name) = '' then
      raise exception '세금계산서 발행 시 거래처 상호는 필수입니다';
    end if;
    if new.counterparty_representative_name is null or trim(new.counterparty_representative_name) = '' then
      raise exception '세금계산서 발행 시 거래처 대표자명은 필수입니다';
    end if;
    if new.supply_amount_krw is null or new.supply_amount_krw <= 0 then
      raise exception '세금계산서 발행 시 공급가액은 0보다 커야 합니다';
    end if;
    if new.legal_snapshot is null or new.legal_snapshot = '{}'::jsonb then
      raise exception '세금계산서 발행 시 법적 스냅샷(legal_snapshot)은 필수입니다';
    end if;
  end if;

  -- 발행 후 상태 강등 및 주요 정보 수정 금지
  if tg_op = 'UPDATE' and old.status = 'ISSUED' then
    if new.status is distinct from old.status and new.status != 'CANCELLED' then
      raise exception '발행(ISSUED)된 세금계산서는 상태를 강등하거나 임의 변경할 수 없습니다: % -> % (취소는 수정세금계산서 발행 또는 CANCELLED만 허용)', old.status, new.status;
    end if;
    if new.supply_amount_krw is distinct from old.supply_amount_krw
       or new.tax_amount_krw is distinct from old.tax_amount_krw
       or new.supplier_party_id is distinct from old.supplier_party_id
       or new.customer_party_id is distinct from old.customer_party_id
       or new.counterparty_biz_reg_no is distinct from old.counterparty_biz_reg_no
       or new.counterparty_company_name is distinct from old.counterparty_company_name
       or new.counterparty_representative_name is distinct from old.counterparty_representative_name
       or new.legal_snapshot is distinct from old.legal_snapshot then
      raise exception '발행(ISSUED)된 세금계산서의 금액·당사자·스냅샷은 수정할 수 없습니다 (수정은 수정세금계산서 새 행으로 발행하십시오)';
    end if;
  end if;

  return new;
end; $$;

create or replace function app.guard_payroll_run_lifecycle() returns trigger language plpgsql as $$
declare
  v_missing_count integer;
begin
  if tg_op = 'DELETE' then
    if old.status in ('FINALIZED', 'PAID') then
      raise exception '확정(FINALIZED) 또는 지급(PAID)된 급여 런은 삭제할 수 없습니다 (ID: %)', old.id;
    end if;
    return old;
  end if;

  -- PAID 전환 시 계좌 암호문 필수 검사
  if new.status = 'PAID' and old.status is distinct from 'PAID' then
    select count(*) into v_missing_count
    from app.payroll_result pr
    where pr.payroll_run_id = new.id
      and (pr.encrypted_bank_account is null or length(pr.encrypted_bank_account) = 0);

    if v_missing_count > 0 then
      raise exception '급여 PAID 전환 실패: 계좌 암호문(encrypted_bank_account)이 누락된 급여 결과가 %건 존재합니다', v_missing_count;
    end if;
  end if;

  -- FINALIZED/PAID 상태일 때 상태 강등 및 주요 필드 수정 금지
  if tg_op = 'UPDATE' and old.status in ('FINALIZED', 'PAID') then
    if old.status = 'FINALIZED' and new.status not in ('FINALIZED', 'PAID') then
      raise exception '확정(FINALIZED)된 급여 런은 PAID 상태로만 전이할 수 있습니다 (상태 강등 불가: % -> %)', old.status, new.status;
    end if;
    if old.status = 'PAID' and new.status is distinct from 'PAID' then
      raise exception '지급(PAID) 완료된 급여 런의 상태는 변경할 수 없습니다';
    end if;
    if new.period_start is distinct from old.period_start
       or new.period_end is distinct from old.period_end
       or new.formula_version is distinct from old.formula_version
       or new.input_snapshot is distinct from old.input_snapshot
       or new.document_no is distinct from old.document_no then
      raise exception '확정(FINALIZED) 또는 지급(PAID)된 급여 런의 주요 명세는 수정할 수 없습니다';
    end if;
  end if;

  return new;
end; $$;


-- 6. stock_movement LOT·시리얼 열 보강 및 process_stock_movement_balance 트리거 개선
alter table app.stock_movement
  add column if not exists lot_id uuid references app.inventory_lot(id),
  add column if not exists serial_id uuid;

create or replace function app.process_stock_movement_balance() returns trigger language plpgsql as $$
declare
  v_allow_negative boolean := false;
  v_from_bal record;
  v_to_bal record;
  v_available numeric(20,6);
begin
  if (tg_op = 'INSERT' and new.status = 'POSTED')
     or (tg_op = 'UPDATE' and old.status is distinct from 'POSTED' and new.status = 'POSTED') then

    -- 1. 출고 위치 처리: 행 잠금 및 가용량 검증 (HOLD 포함)
    if new.from_location_id is not null then
      insert into app.stock_balance (company_id, tax_unit_id, item_id, location_id, lot_id, serial_id, on_hand, reserved, hold)
      values (new.company_id, new.tax_unit_id, new.item_id, new.from_location_id, new.lot_id, new.serial_id, 0, 0, 0)
      on conflict (company_id, item_id, location_id, lot_id, serial_id) do nothing;

      select * into v_from_bal
      from app.stock_balance
      where company_id = new.company_id
        and item_id = new.item_id
        and location_id = new.from_location_id
        and lot_id is not distinct from new.lot_id
        and serial_id is not distinct from new.serial_id
      for update;

      v_available := (v_from_bal.on_hand - new.quantity) - v_from_bal.reserved - v_from_bal.hold;

      if v_available < 0 then
        select coalesce(
          (select case
             when jsonb_typeof(value) = 'boolean' then value::text::boolean
             when value ? 'allow_negative_stock' then (value->>'allow_negative_stock')::boolean
             else false end
           from app.company_setting
           where company_id = new.company_id
             and (setting_key = 'allow_negative_stock' or setting_key = 'inventory')
             and effective_from <= clock_timestamp()
             and (effective_to is null or effective_to > clock_timestamp())
             and cancelled_at is null
           order by effective_from desc limit 1),
          false
        ) into v_allow_negative;

        if not v_allow_negative then
          raise exception '음수 재고는 허용되지 않습니다: 품목 %, 위치 %, LOT %, 현재고 %, 출고요청 % (가용량 부족: 잔여 가용량 %)',
            new.item_id, new.from_location_id, new.lot_id, v_from_bal.on_hand, new.quantity, (v_from_bal.on_hand - v_from_bal.reserved - v_from_bal.hold);
        end if;
      end if;

      update app.stock_balance
      set on_hand = on_hand - new.quantity,
          updated_at = clock_timestamp()
      where id = v_from_bal.id;
    end if;

    -- 2. 입고 위치 처리: 행 잠금 및 잔액 가산
    if new.to_location_id is not null then
      insert into app.stock_balance (company_id, tax_unit_id, item_id, location_id, lot_id, serial_id, on_hand, reserved, hold)
      values (new.company_id, new.tax_unit_id, new.item_id, new.to_location_id, new.lot_id, new.serial_id, 0, 0, 0)
      on conflict (company_id, item_id, location_id, lot_id, serial_id) do nothing;

      select * into v_to_bal
      from app.stock_balance
      where company_id = new.company_id
        and item_id = new.item_id
        and location_id = new.to_location_id
        and lot_id is not distinct from new.lot_id
        and serial_id is not distinct from new.serial_id
      for update;

      update app.stock_balance
      set on_hand = on_hand + new.quantity,
          updated_at = clock_timestamp()
      where id = v_to_bal.id;
    end if;

  end if;

  return new;
end; $$;


-- 7. sales_order_line 수량/단가 정밀도 확장 (MAX_SAFE_INTEGER 오버플로우 방어)
alter table app.sales_order_line
  alter column quantity type numeric(28,6),
  alter column unit_price type numeric(28,4);

