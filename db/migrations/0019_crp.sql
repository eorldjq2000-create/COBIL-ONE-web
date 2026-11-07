-- CRP engine metadata and missing input relationships. Existing generic rows stay valid.
alter table app.routing add column item_id uuid,
  add constraint crp_routing_item_fk foreign key(company_id,item_id) references app.item(company_id,id);
alter table app.equipment
  add column crp_daily_hours numeric(8,4) not null default 8
    check(crp_daily_hours >= 0 and crp_daily_hours <= 24),
  add column crp_equipment_count integer not null default 1
    check(crp_equipment_count >= 0 and crp_equipment_count <= 100000);
alter table app.production_order add column mrp_requirement_id uuid,
  add constraint crp_order_requirement_fk foreign key(company_id,mrp_requirement_id)
    references app.mrp_requirement(company_id,id);
alter table app.crp_run
  add column input_snapshot jsonb,
  add column algorithm_version text,
  add column period_start date,
  add column period_end date,
  add column bucket_type text check(bucket_type in ('DAY','WEEK')),
  add constraint crp_engine_metadata check(input_snapshot is null or (
    algorithm_version is not null and mrp_run_id is not null and
    period_start is not null and period_end is not null and bucket_type is not null and
    period_start <= period_end and period_end - period_start <= 365));
alter table app.crp_load add column overloaded boolean
  generated always as (load_minutes > capacity_minutes) stored;
create unique index crp_engine_source_period on app.crp_run
  (company_id,branch_id,mrp_run_id,period_start,period_end,bucket_type) nulls not distinct
  where input_snapshot is not null;

-- SECURITY INVOKER: RLS and the caller's verified begin_request context remain active.
create function app.guard_crp_run() returns trigger
language plpgsql set search_path = app, pg_temp as $$
begin
  if tg_op <> 'INSERT' and old.input_snapshot is not null then
    if tg_op = 'DELETE' or old.status in ('FROZEN','RELEASED','POSTED','CLOSED') then
      raise exception using errcode='23514', message='CRP_RESULT_LOCKED';
    end if;
    if old.status <> 'RUNNING' and (
      (to_jsonb(new) - array['status','updated_at','row_version']) is distinct from
      (to_jsonb(old) - array['status','updated_at','row_version']) or
      new.status not in ('CALCULATED','FROZEN','RELEASED','POSTED','CLOSED')
    ) then
      raise exception using errcode='23514', message='CRP_RESULT_IMMUTABLE';
    end if;
  end if;
  if tg_op <> 'DELETE' and new.input_snapshot is not null then
    if not exists(select 1 from app.mrp_run m where m.company_id=new.company_id
      and m.id=new.mrp_run_id and m.branch_id is not distinct from new.branch_id
      and m.cancelled_at is null and m.status in ('FROZEN','RELEASED')) then
      raise exception using errcode='23514', message='CRP_SOURCE_NOT_CONFIRMED';
    end if;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger crp_run_guard before insert or update or delete on app.crp_run
  for each row execute function app.guard_crp_run();

create function app.guard_crp_load() returns trigger
language plpgsql set search_path = app, pg_temp as $$
declare
  parent app.crp_run;
  parent_ids uuid[];
begin
  if tg_op = 'DELETE' then parent_ids := array[old.crp_run_id];
  elsif tg_op = 'UPDATE' then parent_ids := array[old.crp_run_id,new.crp_run_id];
  else parent_ids := array[new.crp_run_id]; end if;
  for parent in select * from app.crp_run where id=any(parent_ids) order by id for update loop
    if parent.input_snapshot is not null then
      if parent.status <> 'RUNNING' then
        raise exception using errcode='23514', message='CRP_RESULT_LOCKED';
      end if;
      if new.company_id <> parent.company_id or
         new.branch_id is distinct from parent.branch_id or
         new.load_minutes < 0 or new.capacity_minutes < 0 then
        raise exception using errcode='23514', message='CRP_LOAD_INVALID';
      end if;
    end if;
  end loop;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger crp_load_guard before insert or update or delete on app.crp_load
  for each row execute function app.guard_crp_load();
revoke all on function app.guard_crp_run(),app.guard_crp_load() from public;
grant execute on function app.guard_crp_run(),app.guard_crp_load() to cobil_app;
alter function app.guard_crp_run() owner to cobil_owner;
alter function app.guard_crp_load() owner to cobil_owner;
