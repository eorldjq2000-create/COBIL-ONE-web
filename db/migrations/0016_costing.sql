-- Costing results extend the existing section 9 tables; legacy rows remain valid.
alter table app.cost_run
  add column total_actual_cost_krw bigint,
  add column total_standard_cost_krw bigint,
  add column total_variance_krw bigint,
  add column finished_cost_krw bigint,
  add column wip_cost_krw bigint;
alter table app.cost_component
  -- Keep the generic resource's five-column contract; details belong in allocation_basis.
  add constraint costing_component_sum check (allocation_basis->>'engine' is distinct from 'pgr5-costing-v1' or
    coalesce(amount_krw >= 0 and
     (allocation_basis->>'finished_amount_krw')::bigint >= 0 and
     (allocation_basis->>'wip_amount_krw')::bigint >= 0 and
     (allocation_basis->>'standard_amount_krw')::bigint >= 0 and
     amount_krw::numeric = (allocation_basis->>'finished_amount_krw')::bigint::numeric +
       (allocation_basis->>'wip_amount_krw')::bigint::numeric and
     (allocation_basis->>'variance_amount_krw')::bigint::numeric =
       amount_krw::numeric - (allocation_basis->>'standard_amount_krw')::bigint::numeric,false)),
  add constraint costing_component_run_fk foreign key (company_id,cost_run_id)
    references app.cost_run(company_id,id),
  add constraint costing_component_order_fk foreign key (company_id,production_order_id)
    references app.production_order(company_id,id);
create unique index costing_month_once on app.cost_run
  (company_id,branch_id,period_start) nulls not distinct
  where formula_version = 'pgr5-costing-v1' and cancelled_at is null;
create unique index costing_order_component_once on app.cost_component
  (company_id,cost_run_id,production_order_id,component_type)
  where allocation_basis->>'engine' = 'pgr5-costing-v1';

-- Definer rights are needed only to lock configuration tables (app has SELECT only)
-- and to see company-level closing locks even from a branch request.
-- 0002 revoked PUBLIC EXECUTE; the non-login owner needs the RLS helpers too.
grant execute on function app.current_company_id(),app.current_actor_id(),
  app.current_company_wide(),app.current_allowed_branch_ids(),app.can(uuid,text,jsonb) to cobil_owner;
create function app.lock_costing_inputs(p_company uuid,p_branch uuid,p_month date)
returns void language plpgsql security definer set search_path = app,pg_temp as $$
declare
  v_scope text;
  v_closed boolean;
begin
  if p_company is null or app.current_company_id() is distinct from p_company or
     (not app.current_company_wide() and
       (p_branch is null or not p_branch=any(app.current_allowed_branch_ids()))) or
     not app.can(app.current_actor_id(),'approve',
       jsonb_build_object('type','cost_run','branch_id',p_branch)) then
    raise exception using errcode='42501', message='COSTING_FORBIDDEN';
  end if;
  if p_month is null or p_month<>date_trunc('month',p_month)::date then
    raise exception using errcode='23514', message='COSTING_INVALID_PERIOD';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('costing:' || p_company::text,0));
  -- SHARE locks prevent input edits, inserts and closing races until COMMIT.
  lock table app.production_order,app.production_material,app.production_operation,
    app.production_output,app.stock_movement,app.wip_event,app.company_setting,
    app.module_closing_lock in share mode;
  -- Closing keys are company-wide. Restore the branch RLS scope before returning.
  v_scope := current_setting('app.company_wide',true);
  perform set_config('app.company_wide','true',true);
  select exists (select 1 from app.module_closing_lock where company_id=p_company
    and module_type in ('INVENTORY','ACCOUNTING') and is_locked and cancelled_at is null
    and lock_year_month >= date_trunc('month',p_month)::date
    and lock_year_month < (date_trunc('month',p_month)+interval '1 month')::date) into v_closed;
  perform set_config('app.company_wide',v_scope,true);
  if v_closed then
    raise exception using errcode='23514', message='COSTING_MONTH_CLOSED';
  end if;
end; $$;
alter function app.lock_costing_inputs(uuid,uuid,date) owner to cobil_owner;
revoke all on function app.lock_costing_inputs(uuid,uuid,date) from public;
grant execute on function app.lock_costing_inputs(uuid,uuid,date) to cobil_app;

create function app.guard_costing_run() returns trigger language plpgsql as $$
begin
  if tg_op <> 'INSERT' and old.status='POSTED' then
    raise exception using errcode='23514', message='COSTING_RESULT_FROZEN';
  end if;
  if tg_op <> 'INSERT' and old.formula_version='pgr5-costing-v1' then
    if tg_op='DELETE' or old.status <> 'DRAFT' then
      if tg_op='UPDATE' and old.status='CALCULATED' and new.status='POSTED' and
        (to_jsonb(new)-array['status','updated_at','updated_by','row_version']) =
        (to_jsonb(old)-array['status','updated_at','updated_by','row_version']) then
        return new;
      end if;
      raise exception using errcode='23514', message='COSTING_RESULT_FROZEN';
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  if new.formula_version='pgr5-costing-v1' then
    perform app.lock_costing_inputs(new.company_id,new.branch_id,new.period_start);
    if new.period_start <> date_trunc('month',new.period_start)::date or
       new.period_end <> (new.period_start+interval '1 month'-interval '1 day')::date then
      raise exception using errcode='23514', message='COSTING_INVALID_PERIOD';
    end if;
    if exists(select 1 from app.cost_run r where r.company_id=new.company_id and r.id<>new.id
      and r.cancelled_at is null and r.status<>'FAILED'
      and r.period_start<=new.period_end and r.period_end>=new.period_start
      and (r.branch_id is null or new.branch_id is null or r.branch_id=new.branch_id)) then
      raise exception using errcode='23514', message='COSTING_PERIOD_EXISTS';
    end if;
    if tg_op='INSERT' and new.status<>'DRAFT' then
      raise exception using errcode='23514', message='COSTING_INVALID_STATE';
    end if;
  end if;
  return new;
end; $$;
revoke all on function app.guard_costing_run() from public;
grant execute on function app.guard_costing_run() to cobil_app;
create trigger guard_costing_run before insert or update or delete on app.cost_run
  for each row execute function app.guard_costing_run();

create function app.guard_costing_component() returns trigger language plpgsql as $$
declare
  parent app.cost_run;
begin
  if tg_op <> 'INSERT' then
    select * into parent from app.cost_run where company_id=old.company_id and id=old.cost_run_id for update;
    if parent.status='POSTED' or (parent.formula_version='pgr5-costing-v1' and parent.status<>'DRAFT') then
      raise exception using errcode='23514', message='COSTING_RESULT_FROZEN';
    end if;
  end if;
  if tg_op='DELETE' then return old; end if;
  select * into parent from app.cost_run where company_id=new.company_id and id=new.cost_run_id for update;
  if not found or parent.status='POSTED' or
     (parent.formula_version='pgr5-costing-v1' and parent.status<>'DRAFT') then
    raise exception using errcode='23514', message='COSTING_RESULT_FROZEN';
  end if;
  if parent.formula_version='pgr5-costing-v1' then
    perform app.lock_costing_inputs(parent.company_id,parent.branch_id,parent.period_start);
    if new.allocation_basis->>'engine' is distinct from 'pgr5-costing-v1' or new.production_order_id is null or
       new.branch_id is distinct from parent.branch_id or
       not exists(select 1 from app.production_order o where o.company_id=new.company_id
         and o.id=new.production_order_id and o.item_id::text=new.allocation_basis->>'item_id'
         and (parent.branch_id is null or o.branch_id=parent.branch_id)) then
      raise exception using errcode='23514', message='COSTING_COMPONENT_SCOPE';
    end if;
  end if;
  return new;
end; $$;
revoke all on function app.guard_costing_component() from public;
grant execute on function app.guard_costing_component() to cobil_app;
create trigger guard_costing_component before insert or update or delete on app.cost_component
  for each row execute function app.guard_costing_component();
