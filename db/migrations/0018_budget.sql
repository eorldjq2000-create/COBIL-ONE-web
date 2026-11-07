-- PGR5-BGT: immutable computation/check snapshots; existing migrations stay unchanged.
alter table app.expense_line add column dimension_id uuid;
alter table app.expense_line add constraint budget_expense_dimension_fk
  foreign key(company_id, dimension_id) references app.accounting_dimension(company_id, id);
alter table app.card_transaction add column account_id uuid, add column dimension_id uuid;
alter table app.card_transaction add constraint budget_card_account_fk
  foreign key(company_id, account_id) references app.account(company_id, id);
alter table app.card_transaction add constraint budget_card_dimension_fk
  foreign key(company_id, dimension_id) references app.accounting_dimension(company_id, id);

create table app.budget_snapshot (
  id uuid primary key default app.uuidv7(),
  company_id uuid not null references app.company(id),
  branch_id uuid,
  tax_unit_id uuid,
  budget_id uuid not null,
  period_no integer not null check(period_no > 0),
  document_no text not null,
  kind text not null check(kind in ('RUN','APPROVAL_CHECK')),
  expense_claim_id uuid,
  starts_on date not null,
  ends_on date not null check(ends_on >= starts_on),
  control_mode text not null check(control_mode in ('NONE','WARN','BLOCK')),
  status text not null default 'FINALIZED' check(status = 'FINALIZED'),
  allocated_amount_krw bigint not null check(allocated_amount_krw >= 0),
  actual_amount_krw bigint not null,
  remaining_amount_krw bigint not null,
  allowed boolean not null,
  results jsonb not null check(jsonb_typeof(results) = 'object'),
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid,
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid,
  row_version bigint not null default 1,
  cancelled_at timestamptz,
  cancelled_by uuid,
  cancel_reason text,
  unique(company_id, id),
  unique nulls not distinct(company_id, tax_unit_id, document_no),
  foreign key(company_id, budget_id) references app.budget(company_id, id),
  foreign key(company_id, expense_claim_id) references app.expense_claim(company_id, id),
  check((kind = 'RUN' and expense_claim_id is null)
     or (kind = 'APPROVAL_CHECK' and expense_claim_id is not null))
);
create unique index budget_snapshot_one_run
  on app.budget_snapshot(company_id, budget_id, period_no) where kind = 'RUN';
alter table app.budget_snapshot owner to cobil_owner;
alter table app.budget_snapshot enable row level security;
alter table app.budget_snapshot force row level security;
create policy budget_snapshot_scope on app.budget_snapshot
  using (company_id = app.current_company_id() and
    (app.current_company_wide() or branch_id = any(app.current_allowed_branch_ids())))
  with check (company_id = app.current_company_id() and
    (app.current_company_wide() or branch_id = any(app.current_allowed_branch_ids())));
grant select, insert on app.budget_snapshot to cobil_app;
create trigger enforce_scope before insert on app.budget_snapshot
  for each row execute function app.enforce_scope_company();
create trigger audit_mutation after insert on app.budget_snapshot
  for each row execute function app.record_audit_event();
create trigger budget_snapshot_immutable before update or delete on app.budget_snapshot
  for each row execute function app.reject_mutation();

create function app.guard_budget_snapshot() returns trigger language plpgsql as $$
begin
  if app.current_company_id() is distinct from new.company_id
     or app.current_request_id() is null
     or not app.can(app.current_actor_id(), 'approve',
       jsonb_build_object('type','budget_snapshot','branch_id',new.branch_id)) then
    raise insufficient_privilege using message = 'budget snapshot context or permission missing';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('budget:' || new.company_id::text || ':' || new.budget_id::text, 0));
  if not exists(select 1 from app.budget b
      join app.fiscal_year fy on fy.company_id = b.company_id and fy.id = b.fiscal_year_id
      join app.accounting_period p on p.company_id = b.company_id and p.fiscal_year_id = fy.id
      where b.company_id = new.company_id and b.id = new.budget_id
        and b.branch_id is not distinct from new.branch_id
        and b.tax_unit_id is not distinct from new.tax_unit_id
        and b.cancelled_at is null and b.status in ('APPROVED','ACTIVE')
        and fy.status = 'OPEN' and fy.cancelled_at is null
        and p.status = 'OPEN' and p.cancelled_at is null and p.period_no = new.period_no
        and p.starts_on = new.starts_on and p.ends_on = new.ends_on)
     or exists(select 1 from app.module_closing_lock m
       where m.company_id = new.company_id and m.module_type = 'ACCOUNTING'
         and m.is_locked and m.cancelled_at is null
         and m.lock_year_month <= new.ends_on
         and (m.lock_year_month + interval '1 month')::date > new.starts_on) then
    raise check_violation using message = 'budget or accounting period is not open';
  end if;
  new.created_by := app.current_actor_id();
  new.updated_by := app.current_actor_id();
  return new;
end;
$$;
alter function app.guard_budget_snapshot() owner to cobil_owner;
revoke all on function app.guard_budget_snapshot() from public;
grant execute on function app.guard_budget_snapshot() to cobil_app;
create trigger budget_snapshot_context before insert on app.budget_snapshot
  for each row execute function app.guard_budget_snapshot();
