-- 미결 원장의 통화·계정·환율을 확정 분개선에서 스냅숏한다.
alter table app.journal_line add column due_date date;
alter table app.open_item
  add column account_id uuid,
  add column ledger_side text check (ledger_side in ('AR','AP')),
  add column transaction_currency char(3) not null default 'KRW',
  add column original_amount_foreign numeric(20,4),
  add column exchange_rate numeric(20,10),
  add column exchange_rate_source text,
  add column exchange_rate_date date,
  add column fx_rounding text not null default 'ROUND' check (fx_rounding in ('ROUND','CEIL','FLOOR'));

-- 기존 행도 원분개에서만 채운다. 참조나 AR/AP 분류가 없으면 NOT NULL/FK 검증으로 전체 롤백한다.
do $$ begin
  if exists (select 1 from app.open_item o join app.journal_line l
    on l.company_id=o.company_id and l.id=o.journal_line_id where l.transaction_currency <> 'KRW') then
    raise exception 'Existing foreign open items require rounding/allocation reconciliation';
  end if;
end; $$;
update app.open_item o set account_id=l.account_id,
  ledger_side=case when upper(btrim(a.control_type)) in ('AR','AP') then upper(btrim(a.control_type)) end,
  transaction_currency=l.transaction_currency,
  original_amount_foreign=case when l.transaction_currency <> 'KRW' then abs(l.transaction_amount) end,
  exchange_rate=case when l.transaction_currency <> 'KRW' then l.exchange_rate end,
  exchange_rate_source=case when l.transaction_currency <> 'KRW' then l.exchange_rate_source end,
  exchange_rate_date=case when l.transaction_currency <> 'KRW' then l.exchange_rate_date end
from app.journal_line l join app.account a on a.company_id=l.company_id and a.id=l.account_id
where o.company_id=l.company_id and o.journal_line_id=l.id;
alter table app.open_item
  alter column account_id set not null,
  alter column ledger_side set not null,
  add constraint uq_openitem_line unique (company_id, journal_line_id),
  add constraint fk_openitem_line foreign key (company_id, journal_line_id) references app.journal_line(company_id,id),
  add constraint fk_openitem_party foreign key (company_id, party_id) references app.party(company_id,id),
  add constraint fk_openitem_account foreign key (company_id, account_id) references app.account(company_id,id),
  add constraint ck_openitem_nonzero check (original_amount_krw <> 0),
  add constraint ck_openitem_fx check (
    (transaction_currency = 'KRW' and original_amount_foreign is null and exchange_rate is null
      and exchange_rate_source is null and exchange_rate_date is null)
    or (transaction_currency <> 'KRW' and transaction_currency ~ '^[A-Z]{3}$'
      and original_amount_foreign is not null and original_amount_foreign > 0
      and exchange_rate is not null and exchange_rate > 0
      and exchange_rate_source is not null and btrim(exchange_rate_source) <> ''
      and exchange_rate_date is not null)
  );

alter table app.open_item_allocation
  add column amount_foreign numeric(20,4) check (amount_foreign > 0),
  add constraint fk_openalloc_debit foreign key (company_id, debit_open_item_id) references app.open_item(company_id,id),
  add constraint fk_openalloc_credit foreign key (company_id, credit_open_item_id) references app.open_item(company_id,id);
create index openalloc_debit on app.open_item_allocation(company_id,debit_open_item_id,allocated_on);
create index openalloc_credit on app.open_item_allocation(company_id,credit_open_item_id,allocated_on);
revoke delete on app.open_item, app.open_item_allocation from cobil_app;

-- 승인은 API와 DB에서 확인한다. 권한 상승이 필요 없으므로 SECURITY INVOKER다.
create function app.guard_openitem_result() returns trigger
language plpgsql security invoker set search_path = app, pg_temp as $$
declare
  source record;
  d app.open_item;
  c app.open_item;
  item app.open_item;
  used_krw numeric;
  used_foreign numeric;
  converted numeric;
begin
  if tg_op = 'DELETE' then
    raise exception using errcode = '23514', message = 'Immutable openitem result';
  end if;
  if tg_op = 'UPDATE' then
    if tg_table_name = 'open_item_allocation' then
      raise exception using errcode = '23514', message = 'Immutable allocation';
    end if;
    if old.status in ('SETTLED','VOID') or
      (to_jsonb(new) - array['status','updated_at','updated_by','row_version']) is distinct from
      (to_jsonb(old) - array['status','updated_at','updated_by','row_version']) then
      raise exception using errcode = '23514', message = 'Immutable openitem snapshot';
    end if;
    select coalesce(sum(amount_krw),0) into used_krw from app.open_item_allocation
      where company_id=new.company_id and (debit_open_item_id=new.id or credit_open_item_id=new.id);
    if used_krw > abs(new.original_amount_krw::numeric) or new.status is distinct from
      (case when used_krw=0 then 'OPEN' when used_krw=abs(new.original_amount_krw::numeric)
        then 'SETTLED' else 'PARTIALLY_SETTLED' end) then
      raise exception using errcode = '23514', message = 'Openitem status mismatch';
    end if;
  end if;
  if app.current_request_id() is null or new.company_id is distinct from app.current_company_id()
    or not app.can(app.current_actor_id(), 'approve',
      jsonb_build_object('type','open_item','branch_id',new.branch_id)) then
    raise exception using errcode = '23514', message = 'Openitem approval context required';
  end if;
  if tg_table_name = 'open_item' and tg_op = 'INSERT' then
    select l.*,j.status as entry_status,j.cancelled_at as entry_cancelled,a.control_type,
      j.branch_id as entry_branch,j.tax_unit_id as entry_tax_unit,a.cancelled_at as account_cancelled into source
    from app.journal_line l join app.journal_entry j on j.company_id=l.company_id and j.id=l.journal_entry_id
      join app.account a on a.company_id=l.company_id and a.id=l.account_id
    where l.company_id=new.company_id and l.id=new.journal_line_id;
    if not found or source.entry_status <> 'POSTED' or source.entry_cancelled is not null
      or source.account_cancelled is not null
      or (source.branch_id,source.tax_unit_id) is distinct from (source.entry_branch,source.entry_tax_unit)
      or source.cancelled_at is not null or new.status <> 'OPEN' or new.cancelled_at is not null
      or (new.party_id,new.account_id,new.branch_id,new.tax_unit_id,new.due_date,new.transaction_currency,
          new.original_amount_krw,new.ledger_side) is distinct from
         (source.party_id,source.account_id,source.branch_id,source.tax_unit_id,source.due_date,
          source.transaction_currency,source.base_debit_amount-source.base_credit_amount,upper(btrim(source.control_type)))
      or (source.transaction_currency <> 'KRW' and
         (new.original_amount_foreign,new.exchange_rate,new.exchange_rate_source,new.exchange_rate_date) is distinct from
         (abs(source.transaction_amount),source.exchange_rate,source.exchange_rate_source,source.exchange_rate_date)) then
      raise exception using errcode = '23514', message = 'Openitem source mismatch';
    end if;
  elsif tg_table_name = 'open_item_allocation' then
    perform id from app.open_item where company_id=new.company_id
      and id in (new.debit_open_item_id,new.credit_open_item_id) order by id for update;
    select * into d from app.open_item where company_id=new.company_id and id=new.debit_open_item_id;
    select * into c from app.open_item where company_id=new.company_id and id=new.credit_open_item_id;
    if exists (select 1 from app.open_item o join app.journal_line l
      on l.company_id=o.company_id and l.id=o.journal_line_id join app.journal_entry j
      on j.company_id=l.company_id and j.id=l.journal_entry_id
      where o.company_id=new.company_id and o.id in (d.id,c.id) and j.posting_date > new.allocated_on) then
      raise exception using errcode = '23514', message = 'Allocation predates source';
    end if;
    if d.id is null or c.id is null or d.original_amount_krw <= 0 or c.original_amount_krw >= 0
      or d.status not in ('OPEN','PARTIALLY_SETTLED') or c.status not in ('OPEN','PARTIALLY_SETTLED')
      or d.cancelled_at is not null or c.cancelled_at is not null or new.reversal_of_id is not null
      or new.cancelled_at is not null
      or (d.party_id,d.account_id,d.branch_id,d.tax_unit_id,d.ledger_side,d.transaction_currency,d.exchange_rate,d.fx_rounding)
        is distinct from
         (c.party_id,c.account_id,c.branch_id,c.tax_unit_id,c.ledger_side,c.transaction_currency,c.exchange_rate,c.fx_rounding)
      or (new.branch_id,new.tax_unit_id) is distinct from (d.branch_id,d.tax_unit_id) then
      raise exception using errcode = '23514', message = 'Allocation scope mismatch';
    end if;
    if d.transaction_currency = 'KRW' then
      if new.amount_foreign is not null then
        raise exception using errcode = '23514', message = 'Unexpected foreign allocation';
      end if;
    else
      converted := new.amount_foreign*d.exchange_rate;
      converted := case d.fx_rounding when 'CEIL' then ceil(converted)
        when 'FLOOR' then floor(converted) else round(converted) end;
      if new.amount_foreign is null or converted is distinct from new.amount_krw::numeric then
        raise exception using errcode = '23514', message = 'Allocation FX mismatch';
      end if;
    end if;
    for item in select * from app.open_item where company_id=new.company_id and id in (d.id,c.id) loop
      select coalesce(sum(amount_krw),0)+new.amount_krw,coalesce(sum(amount_foreign),0)+coalesce(new.amount_foreign,0)
        into used_krw,used_foreign from app.open_item_allocation
        where company_id=new.company_id and (debit_open_item_id=item.id or credit_open_item_id=item.id);
      if used_krw > abs(item.original_amount_krw::numeric)
        or (item.original_amount_foreign is not null and (used_foreign > item.original_amount_foreign
          or (used_krw = abs(item.original_amount_krw::numeric)) <> (used_foreign = item.original_amount_foreign))) then
        raise exception using errcode = '23514', message = 'Allocation exceeds remaining amount';
      end if;
    end loop;
  end if;
  return new;
end;
$$;
alter function app.guard_openitem_result() owner to cobil_owner;
revoke all on function app.guard_openitem_result() from public;
grant execute on function app.guard_openitem_result() to cobil_app;
create trigger guard_openitem_result before insert or update or delete on app.open_item
  for each row execute function app.guard_openitem_result();
create trigger guard_openalloc_result before insert or update or delete on app.open_item_allocation
  for each row execute function app.guard_openitem_result();
