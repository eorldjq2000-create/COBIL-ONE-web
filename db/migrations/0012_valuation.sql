-- PGR5: calculation snapshots, protected by the same lock as stock posting and closing.
create table app.inventory_valuation_run (
  id uuid primary key default app.uuidv7(),
  company_id uuid not null references app.company(id),
  branch_id uuid,
  tax_unit_id uuid,
  from_date date not null,
  through_date date not null,
  status text not null default 'CALCULATED'
    check (status in ('CALCULATED','FINALIZED','POSTED','CLOSED')),
  rounding text not null check (rounding in ('ROUND','FLOOR','CEIL')),
  rows_written bigint not null check (rows_written >= 0),
  summary jsonb not null,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  created_by uuid,
  updated_by uuid,
  row_version bigint not null default 1,
  unique(company_id, id),
  unique nulls not distinct(company_id, branch_id, tax_unit_id, from_date),
  foreign key(company_id, branch_id) references app.branch(company_id, id),
  foreign key(company_id, tax_unit_id) references app.tax_unit(company_id, id),
  check(through_date >= from_date)
);
alter table app.inventory_valuation_run owner to cobil_owner;
alter table app.inventory_valuation_run enable row level security;
alter table app.inventory_valuation_run force row level security;
create policy company_branch_scope on app.inventory_valuation_run
  using (company_id = app.current_company_id() and
    (branch_id is null or app.current_company_wide() or branch_id = any(app.current_allowed_branch_ids())))
  with check (company_id = app.current_company_id() and
    (branch_id is null or app.current_company_wide() or branch_id = any(app.current_allowed_branch_ids())));
grant select, insert, update on app.inventory_valuation_run to cobil_app;
create trigger enforce_scope before insert or update on app.inventory_valuation_run
  for each row execute function app.enforce_scope_company();
create trigger touch_audit before update on app.inventory_valuation_run
  for each row execute function app.touch_audit_columns();
create trigger audit_mutation after insert or update or delete on app.inventory_valuation_run
  for each row execute function app.record_audit_event();

alter table app.inventory_valuation_layer
  add column valuation_run_id uuid,
  add column balance_quantity numeric(20,6),
  add column balance_value_krw bigint,
  add column average_cost_krw numeric(20,4),
  add foreign key(company_id, valuation_run_id) references app.inventory_valuation_run(company_id, id),
  add foreign key(company_id, stock_movement_id) references app.stock_movement(company_id, id),
  add constraint valuation_balance_valid check (valuation_run_id is null or
    (balance_quantity is not null and balance_quantity >= 0 and
     balance_value_krw is not null and balance_value_krw >= 0 and
     average_cost_krw is not null and average_cost_krw >= 0 and
     unit_cost_krw >= 0 and total_cost_krw >= 0 and cancelled_at is null and
     method = 'MOVING_AVERAGE' and correction_of_id is null));
create unique index valuation_movement_once on app.inventory_valuation_layer(company_id, stock_movement_id)
  where method = 'MOVING_AVERAGE' and correction_of_id is null;

create function app.valuation_serialise() returns trigger
language plpgsql set search_path = app, pg_temp as $$
begin
  if tg_op = 'UPDATE' and new.company_id is distinct from old.company_id then
    raise exception using errcode = '23514', message = 'VALUATION_SCOPE_IMMUTABLE';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(coalesce(new.company_id, old.company_id)::text || ':valuation', 0));
  return coalesce(new, old);
end; $$;
revoke all on function app.valuation_serialise() from public;
grant execute on function app.valuation_serialise() to cobil_app;
create trigger a_valuation_serialise before insert or update or delete on app.stock_movement
  for each row execute function app.valuation_serialise();
create trigger a_valuation_serialise before insert or update or delete on app.module_closing_lock
  for each row execute function app.valuation_serialise();
create trigger a_valuation_serialise before insert or update or delete on app.inventory_valuation_run
  for each row execute function app.valuation_serialise();
create trigger a_valuation_serialise before insert or update or delete on app.inventory_valuation_layer
  for each row execute function app.valuation_serialise();

create function app.guard_valuation_result() returns trigger
language plpgsql set search_path = app, pg_temp as $$
declare
  v_row jsonb := coalesce(to_jsonb(new), to_jsonb(old));
  v_date date;
  v_run app.inventory_valuation_run;
  v_move app.stock_movement;
begin
  if current_user = 'cobil_app' and
    ((v_row->>'company_id')::uuid is distinct from app.current_company_id() or
     not app.can(app.current_actor_id(), 'approve', jsonb_build_object(
       'type', 'inventory_valuation_run', 'branch_id', v_row->>'branch_id'))) then
    raise exception using errcode = '42501', message = 'VALUATION_FORBIDDEN';
  end if;
  if tg_table_name = 'inventory_valuation_run' then
    if tg_op <> 'INSERT' and old.status <> 'CALCULATED' then
      raise exception using errcode = '23514', message = 'VALUATION_FINALIZED';
    end if;
    if tg_op = 'UPDATE' and (new.branch_id is distinct from old.branch_id or
      new.tax_unit_id is distinct from old.tax_unit_id or new.from_date <> old.from_date) then
      raise exception using errcode = '23514', message = 'VALUATION_SCOPE_IMMUTABLE';
    end if;
    v_date := (v_row->>'from_date')::date;
  else
    if tg_op = 'UPDATE' and (new.stock_movement_id <> old.stock_movement_id or
      new.item_id <> old.item_id or new.branch_id is distinct from old.branch_id or
      new.tax_unit_id is distinct from old.tax_unit_id or new.method <> old.method or
      new.correction_of_id is distinct from old.correction_of_id) then
      raise exception using errcode = '23514', message = 'VALUATION_SOURCE_IMMUTABLE';
    end if;
    if tg_op <> 'INSERT' and old.valuation_run_id is not null then
      select * into v_run from app.inventory_valuation_run where company_id = old.company_id and id = old.valuation_run_id;
      if v_run.status is distinct from 'CALCULATED' then
        raise exception using errcode = '23514', message = 'VALUATION_FINALIZED';
      end if;
    end if;
    select * into v_move from app.stock_movement
      where company_id = (v_row->>'company_id')::uuid and id = (v_row->>'stock_movement_id')::uuid;
    v_date := v_move.movement_date;
    if tg_op <> 'DELETE' and new.valuation_run_id is not null then
      select * into v_run from app.inventory_valuation_run where company_id = new.company_id and id = new.valuation_run_id;
      if v_run.status is distinct from 'CALCULATED' or v_move.status is distinct from 'POSTED' or
        v_move.item_id is distinct from new.item_id or
        v_move.branch_id is distinct from new.branch_id or v_move.tax_unit_id is distinct from new.tax_unit_id or
        v_run.branch_id is distinct from new.branch_id or v_run.tax_unit_id is distinct from new.tax_unit_id or
        v_move.movement_date < v_run.from_date or v_move.movement_date > v_run.through_date then
        raise exception using errcode = '23514', message = 'VALUATION_SOURCE_MISMATCH';
      end if;
    end if;
  end if;
  if exists (select 1 from app.module_closing_lock where company_id = (v_row->>'company_id')::uuid
    and module_type = 'INVENTORY' and is_locked and cancelled_at is null
    and (branch_id is null or branch_id = (v_row->>'branch_id')::uuid)
    and (tax_unit_id is null or tax_unit_id = (v_row->>'tax_unit_id')::uuid)
    and v_date < (date_trunc('month', lock_year_month) + interval '1 month')::date) then
    raise exception using errcode = '23514', message = 'VALUATION_CLOSED';
  end if;
  return coalesce(new, old);
end; $$;
revoke all on function app.guard_valuation_result() from public;
grant execute on function app.guard_valuation_result() to cobil_app;
create trigger guard_valuation_result before insert or update or delete on app.inventory_valuation_run
  for each row execute function app.guard_valuation_result();
create trigger guard_valuation_result before insert or update or delete on app.inventory_valuation_layer
  for each row execute function app.guard_valuation_result();
