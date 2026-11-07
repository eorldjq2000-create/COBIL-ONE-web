-- MRP-specific extensions. Existing resource defaults remain compatible.
alter table app.item
  add column min_order_quantity numeric(20,6) not null default 0 check(min_order_quantity >= 0),
  add column order_multiple numeric(20,6) not null default 0.000001 check(order_multiple > 0),
  add column mrp_unit_cost_krw numeric(20,4) not null default 0 check(mrp_unit_cost_krw >= 0);

alter table app.mrp_run
  add column algorithm_version text not null default 'legacy',
  add column version_no integer not null default 1 check(version_no > 0),
  add column previous_run_id uuid,
  add column horizon_start date,
  add column horizon_end date,
  add column total_estimated_cost_krw bigint not null default 0 check(total_estimated_cost_krw >= 0),
  add column requirement_count integer not null default 0 check(requirement_count >= 0),
  add constraint mrp_run_engine_metadata check(algorithm_version <> 'mrp-exact-v1' or
    (mps_plan_id is not null and horizon_start is not null and horizon_end >= horizon_start)),
  add constraint mrp_run_previous_fk foreign key(company_id,previous_run_id)
    references app.mrp_run(company_id,id),
  add constraint mrp_run_plan_fk foreign key(company_id,mps_plan_id)
    references app.mps_plan(company_id,id);

create unique index mrp_run_engine_version on app.mrp_run(company_id,mps_plan_id,version_no)
  where algorithm_version = 'mrp-exact-v1';

alter table app.mrp_requirement
  add column available_quantity numeric(20,6) not null default 0,
  add column scheduled_receipt_quantity numeric(20,6) not null default 0,
  add column safety_stock_quantity numeric(20,6) not null default 0,
  add column order_quantity numeric(20,6) not null default 0 check(order_quantity >= 0),
  add column order_date date,
  add column unit_cost_krw numeric(20,4) not null default 0,
  add column estimated_cost_krw bigint not null default 0 check(estimated_cost_krw >= 0),
  add constraint mrp_requirement_run_fk foreign key(company_id,mrp_run_id)
    references app.mrp_run(company_id,id);

create unique index mrp_requirement_bucket on app.mrp_requirement(company_id,mrp_run_id,item_id,requirement_date);
alter table app.module_closing_lock drop constraint module_closing_lock_module_type_check;
alter table app.module_closing_lock add constraint module_closing_lock_module_type_check
  check(module_type in ('SALES','PURCHASE','INVENTORY','PAYROLL','ACCOUNTING','MRP','ATTENDANCE'));

-- Invoker rights retain RLS. SHARE also prevents a new closing lock during the run.
create function app.assert_mrp_open(p_company uuid,p_branch uuid,p_start date,p_end date)
returns void language plpgsql set search_path = app, pg_temp as $$
begin
  if current_user = 'cobil_app' and
     (app.current_company_id() is distinct from p_company or not app.can(app.current_actor_id(),
       'approve',jsonb_build_object('type','mrp_run','branch_id',p_branch))) then
    raise exception using errcode='42501',message='MRP permission denied';
  end if;
  if p_start is null or p_end is null or p_end < p_start then
    raise exception using errcode='23514',message='Invalid MRP horizon';
  end if;
  lock table app.module_closing_lock in share mode nowait;
  if exists(select 1 from app.module_closing_lock where company_id=p_company
    and (branch_id is null or branch_id is not distinct from p_branch)
    and module_type in ('MRP','INVENTORY') and is_locked and cancelled_at is null
    and lock_year_month between date_trunc('month',p_start)::date and date_trunc('month',p_end)::date) then
    raise exception using errcode='23514',message='MRP period is closed';
  end if;
end $$;

create function app.guard_mrp_result() returns trigger
language plpgsql set search_path = app, pg_temp as $$
declare
  v_run app.mrp_run%rowtype;
  v_row jsonb;
begin
  v_row := to_jsonb(coalesce(new,old));
  if tg_table_name = 'mrp_requirement' then
    if tg_op = 'UPDATE' and (old.mrp_run_id is distinct from new.mrp_run_id or
      old.company_id is distinct from new.company_id) then
      raise exception using errcode='23514',message='MRP parent is immutable';
    end if;
    select * into v_run from app.mrp_run where company_id=(v_row->>'company_id')::uuid
      and id=(v_row->>'mrp_run_id')::uuid for update;
    if not found then
      raise exception using errcode='23514',message='MRP parent not found';
    end if;
    if v_run.branch_id is distinct from (v_row->>'branch_id')::uuid then
      raise exception using errcode='23514',message='MRP branch mismatch';
    end if;
    if v_run.status in ('FROZEN','RELEASED','POSTED','CLOSED') or
      (v_run.algorithm_version='mrp-exact-v1' and v_run.status <> 'RUNNING') then
      raise exception using errcode='23514',message='MRP result is immutable';
    end if;
    if v_run.algorithm_version='mrp-exact-v1' then
      perform app.assert_mrp_open(v_run.company_id,v_run.branch_id,
        least((v_row->>'requirement_date')::date,(v_row->>'order_date')::date),
        greatest((v_row->>'requirement_date')::date,(v_row->>'order_date')::date));
    end if;
  else
    if tg_op <> 'INSERT' then
      if old.algorithm_version='mrp-exact-v1' and
        (to_jsonb(new)-array['status','updated_at','updated_by','row_version',
          'requirement_count','total_estimated_cost_krw']) is distinct from
        (to_jsonb(old)-array['status','updated_at','updated_by','row_version',
          'requirement_count','total_estimated_cost_krw']) then
        raise exception using errcode='23514',message='MRP snapshot is immutable';
      end if;
      if old.status in ('FROZEN','RELEASED','POSTED','CLOSED') or
        (old.algorithm_version='mrp-exact-v1' and tg_op='DELETE') then
        raise exception using errcode='23514',message='MRP result is immutable';
      end if;
      if old.algorithm_version='mrp-exact-v1' and old.status <> 'RUNNING' then
        if (to_jsonb(new)-array['status','updated_at','updated_by','row_version']) is distinct from
           (to_jsonb(old)-array['status','updated_at','updated_by','row_version']) or
           old.status <> 'CALCULATED' or new.status not in ('FROZEN','RELEASED','CLOSED') then
          raise exception using errcode='23514',message='MRP result requires a new version';
        end if;
      end if;
    end if;
    if tg_op <> 'DELETE' and new.algorithm_version='mrp-exact-v1' then
      if tg_op='INSERT' and new.status <> 'RUNNING' then
        raise exception using errcode='23514',message='MRP must start running';
      end if;
      perform app.assert_mrp_open(new.company_id,new.branch_id,new.horizon_start,new.horizon_end);
    end if;
  end if;
  return coalesce(new,old);
end $$;

revoke all on function app.assert_mrp_open(uuid,uuid,date,date) from public;
revoke all on function app.guard_mrp_result() from public;
grant execute on function app.assert_mrp_open(uuid,uuid,date,date) to cobil_app;
grant execute on function app.guard_mrp_result() to cobil_app;
alter function app.assert_mrp_open(uuid,uuid,date,date) owner to cobil_owner;
alter function app.guard_mrp_result() owner to cobil_owner;
create trigger guard_mrp_result before insert or update or delete on app.mrp_run
  for each row execute function app.guard_mrp_result();
create trigger guard_mrp_result before insert or update or delete on app.mrp_requirement
  for each row execute function app.guard_mrp_result();
