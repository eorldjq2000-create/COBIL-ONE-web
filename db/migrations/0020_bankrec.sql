alter table app.bank_transaction
  add column if not exists summary text not null default '';

alter table app.journal_line
  add column if not exists bank_account_id uuid;

alter table app.bank_reconciliation
  add column if not exists open_item_id uuid,
  add column if not exists match_method text not null default 'MANUAL' check(match_method in ('AUTO','MANUAL')),
  add column if not exists confirmed_at timestamptz,
  add column if not exists reversed_by uuid references app.member(id),
  add column if not exists reversal_reason text;

alter table app.bank_reconciliation
  add constraint bankrec_reversal_check check (
    (reversed_at is null and reversed_by is null and reversal_reason is null) or
    (reversed_at is not null and reversed_by is not null and nullif(trim(reversal_reason), '') is not null)
  );

alter table app.bank_transaction
  add constraint bankrec_account_fk foreign key(company_id, bank_account_id) references app.bank_account(company_id, id);

alter table app.journal_line
  add constraint fk_journal_line_bank_account foreign key(company_id, bank_account_id) references app.bank_account(company_id, id);

alter table app.bank_reconciliation
  add constraint bankrec_transaction_fk foreign key(company_id, bank_transaction_id) references app.bank_transaction(company_id, id),
  add constraint bankrec_line_fk foreign key(company_id, journal_line_id) references app.journal_line(company_id, id),
  add constraint bankrec_open_item_fk foreign key(company_id, open_item_id) references app.open_item(company_id, id);

create unique index bankrec_active_transaction on app.bank_reconciliation(company_id, bank_transaction_id) where reversed_at is null;
create unique index bankrec_active_line on app.bank_reconciliation(company_id, journal_line_id) where reversed_at is null;
create index bankrec_input_period on app.bank_transaction(company_id, bank_account_id, occurred_at, id);

revoke delete, truncate on app.bank_reconciliation, app.bank_transaction from cobil_app;

create function app.bankrec_guard() returns trigger language plpgsql set search_path=app,pg_temp as $$
declare
  t app.bank_transaction;
  l record;
  o app.open_item;
  remaining numeric;
  bank_date date;
  check_date date;
begin
  if tg_table_name = 'bank_transaction' then
    if (new.id, new.company_id, new.branch_id, new.bank_account_id, new.provider, new.provider_transaction_id,
        new.raw_payload, new.raw_hash, new.occurred_at, new.amount_krw, new.summary) is distinct from
       (old.id, old.company_id, old.branch_id, old.bank_account_id, old.provider, old.provider_transaction_id,
        old.raw_payload, old.raw_hash, old.occurred_at, old.amount_krw, old.summary) then
      raise exception using errcode = '23514', message = 'BANK_SOURCE_IMMUTABLE';
    end if;
    if (new.status = 'MATCHED') is distinct from exists (
      select 1 from app.bank_reconciliation r
      where r.company_id = new.company_id and r.bank_transaction_id = new.id and r.reversed_at is null
    ) then
      raise exception using errcode = '23514', message = 'BANK_STATUS_CONFLICT';
    end if;
    return new;
  end if;

  if app.current_request_id() is null or new.company_id is distinct from app.current_company_id()
    or not app.can(app.current_actor_id(), 'approve', jsonb_build_object('type', 'bank_reconciliation', 'branch_id', new.branch_id)) then
    raise exception using errcode = '23514', message = 'BANKREC_FORBIDDEN';
  end if;

  if tg_op = 'UPDATE' then
    if old.reversed_at is not null then
      raise exception using errcode = '23514', message = 'BANKREC_HISTORY_IMMUTABLE';
    end if;
    if (new.id, new.company_id, new.branch_id, new.bank_transaction_id, new.journal_line_id, new.amount_krw, new.matched_at, new.open_item_id, new.match_method)
      is distinct from (old.id, old.company_id, old.branch_id, old.bank_transaction_id, old.journal_line_id, old.amount_krw, old.matched_at, old.open_item_id, old.match_method) then
      raise exception using errcode = '23514', message = 'BANKREC_HISTORY_IMMUTABLE';
    end if;
    if old.confirmed_at is not null and new.confirmed_at is distinct from old.confirmed_at then
      raise exception using errcode = '23514', message = 'BANKREC_HISTORY_IMMUTABLE';
    end if;
    if new.reversed_at is not null and (new.reversed_by is distinct from app.current_actor_id() or nullif(trim(new.reversal_reason), '') is null) then
      raise exception using errcode = '23514', message = 'BANKREC_HISTORY_IMMUTABLE';
    end if;
    return new;
  end if;

  select * into t from app.bank_transaction where company_id = new.company_id
    and id = new.bank_transaction_id and cancelled_at is null for update;
  if not found or t.branch_id is distinct from new.branch_id then
    raise exception using errcode = '23514', message = 'BANKREC_SCOPE';
  end if;

  select j.posting_date, j.status, j.reversal_of_id, j.cancelled_at as journal_cancelled, j.branch_id as journal_branch,
    a.code, jl.bank_account_id, jl.* into l from app.journal_line jl
    join app.journal_entry j on j.company_id = jl.company_id and j.id = jl.journal_entry_id
    join app.account a on a.company_id = jl.company_id and a.id = jl.account_id
    where jl.company_id = new.company_id and jl.id = new.journal_line_id and jl.cancelled_at is null for update of jl;
  if not found or l.branch_id is distinct from t.branch_id or l.journal_branch is distinct from t.branch_id then
    raise exception using errcode = '23514', message = 'BANKREC_LINE_SCOPE';
  end if;

  lock table app.module_closing_lock, app.accounting_period, app.fiscal_year in share mode;
  bank_date := (t.occurred_at at time zone 'Asia/Seoul')::date;
  foreach check_date in array array[bank_date, l.posting_date] loop
    if not exists (
      select 1 from app.accounting_period p join app.fiscal_year y on y.company_id = p.company_id and y.id = p.fiscal_year_id
      where p.company_id = new.company_id and check_date between p.starts_on and p.ends_on and check_date between y.starts_on and y.ends_on
        and p.status = 'OPEN' and y.status = 'OPEN' and p.cancelled_at is null and y.cancelled_at is null and (p.branch_id is null or p.branch_id = t.branch_id)
    ) or exists (
      select 1 from app.accounting_period p where p.company_id = new.company_id and check_date between p.starts_on and p.ends_on
        and p.status = 'CLOSED' and p.cancelled_at is null and (p.branch_id is null or p.branch_id = t.branch_id)
    ) or exists (
      select 1 from app.module_closing_lock m where m.company_id = new.company_id and m.module_type = 'ACCOUNTING'
        and m.lock_year_month = date_trunc('month', check_date)::date and m.is_locked and m.cancelled_at is null
        and (m.branch_id is null or m.branch_id = t.branch_id)
    ) then
      raise exception using errcode = '23514', message = 'BANKREC_PERIOD_CLOSED';
    end if;
  end loop;

  if t.status <> 'UNMATCHED' or l.status <> 'POSTED' or l.journal_cancelled is not null or l.reversal_of_id is not null
    or new.reversed_at is not null or new.cancelled_at is not null or new.confirmed_at is not null
    or exists (select 1 from app.journal_entry j where j.company_id = new.company_id and j.reversal_of_id = l.journal_entry_id and j.status = 'POSTED' and j.cancelled_at is null)
    or not exists (select 1 from app.bank_account a where a.company_id = t.company_id and a.id = t.bank_account_id
      and a.status = 'ACTIVE' and a.currency_code = 'KRW' and a.cancelled_at is null and a.branch_id is not distinct from t.branch_id)
    or (l.bank_account_id is not null and l.bank_account_id <> t.bank_account_id)
    or (new.match_method = 'AUTO' and (l.bank_account_id is null or abs(bank_date - l.posting_date) > 3)) then
    raise exception using errcode = '23514', message = 'BANKREC_INVALID_SOURCE';
  end if;

  remaining := l.base_debit_amount::numeric - l.base_credit_amount;
  if new.open_item_id is not null then
    select * into o from app.open_item where company_id = new.company_id and id = new.open_item_id and journal_line_id = new.journal_line_id
      and branch_id is not distinct from t.branch_id and cancelled_at is null and status in ('OPEN', 'PARTIALLY_SETTLED') for update;
    if not found then
      raise exception using errcode = '23514', message = 'BANKREC_INVALID_OPEN_ITEM';
    end if;
    lock table app.open_item_allocation in share mode;
    select abs(o.original_amount_krw::numeric) - coalesce(sum(a.amount_krw), 0) into remaining from app.open_item_allocation a
      where a.company_id = new.company_id and a.cancelled_at is null and (a.debit_open_item_id = o.id or a.credit_open_item_id = o.id)
        and a.reversal_of_id is null and not exists (select 1 from app.open_item_allocation r
          where r.company_id = a.company_id and r.reversal_of_id = a.id and r.cancelled_at is null);
    if remaining <= 0 then
      raise exception using errcode = '23514', message = 'BANKREC_SETTLED_OPEN_ITEM';
    end if;
    remaining := remaining * sign(o.original_amount_krw);
  elsif l.code <> '103' then
    raise exception using errcode = '23514', message = 'BANKREC_NOT_BANK_LINE';
  end if;

  if remaining <> t.amount_krw or new.amount_krw::numeric <> abs(t.amount_krw::numeric) then
    raise exception using errcode = '23514', message = 'BANKREC_AMOUNT_MISMATCH';
  end if;

  return new;
end $$;

alter function app.bankrec_guard() owner to cobil_owner;
revoke all on function app.bankrec_guard() from public;
grant execute on function app.bankrec_guard() to cobil_app;
create trigger bankrec_guard before insert or update on app.bank_reconciliation for each row execute function app.bankrec_guard();
create trigger bankrec_source_guard before update on app.bank_transaction for each row execute function app.bankrec_guard();
