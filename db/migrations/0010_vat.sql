-- Explicit invoice snapshots; NULL legacy classifications must be resolved before aggregation.
alter table app.tax_invoice
  add column vat_direction text check (vat_direction in ('SALES','PURCHASE')),
  add column vat_tax_type text check (vat_tax_type in ('TAXABLE','ZERO_RATE','EXEMPT')),
  add column vat_deductible boolean,
  add column vat_tax_code_id uuid;
alter table app.vat_return
  add column calculation_version integer check (calculation_version > 0),
  add column engine_request_id uuid,
  add column sales_supply_krw bigint not null default 0,
  add column sales_tax_krw bigint not null default 0,
  add column purchase_supply_krw bigint not null default 0,
  add column purchase_tax_krw bigint not null default 0,
  add column deductible_tax_krw bigint not null default 0,
  add column payable_tax_krw bigint not null default 0,
  add column source_count integer not null default 0 check (source_count >= 0);
create unique index vat_return_version on app.vat_return
  (company_id,tax_unit_id,period_start,period_end,calculation_version);
alter table app.vat_return_line
  add column vat_direction text check (vat_direction in ('SALES','PURCHASE')),
  add column vat_tax_type text check (vat_tax_type in ('TAXABLE','ZERO_RATE','EXEMPT')),
  add column vat_deductible boolean,
  add column deductible_tax_krw bigint not null default 0;
create unique index vat_return_source on app.vat_return_line
  (company_id,vat_return_id,source_type,source_id);

-- Preserve the old issuance checks, allowing signed corrections only with a valid original.
create or replace function app.guard_tax_invoice_lifecycle() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status <> 'DRAFT' then raise check_violation using message='세금계산서는 삭제할 수 없습니다'; end if;
    return old;
  end if;
  if tg_op = 'UPDATE' and old.status <> 'DRAFT' then
    if old.status = 'CANCELLED' then
      raise check_violation using message='취소(CANCELLED)된 세금계산서는 수정할 수 없습니다';
    end if;
    if (to_jsonb(new) - array['status','updated_at','updated_by','row_version','cancelled_at','cancelled_by','cancel_reason'])
       is distinct from
       (to_jsonb(old) - array['status','updated_at','updated_by','row_version','cancelled_at','cancelled_by','cancel_reason'])
    then raise check_violation using message='금액·당사자·스냅샷은 수정할 수 없습니다'; end if;
    if new.status <> old.status and not (
      (old.status='ISSUED' and new.status in ('QUEUED','CANCELLED')) or
      (old.status='QUEUED' and new.status in ('TRANSMITTED','FAILED','CANCELLED')) or
      (old.status='FAILED' and new.status in ('QUEUED','CANCELLED'))
    ) then raise check_violation using message='VAT_INVOICE_STATUS'; end if;
  end if;
  if new.status = 'ISSUED' then
    if nullif(btrim(new.counterparty_biz_reg_no),'') is null or
       nullif(btrim(new.counterparty_company_name),'') is null or
       nullif(btrim(new.counterparty_representative_name),'') is null or
       new.legal_snapshot = '{}'::jsonb or jsonb_typeof(new.legal_snapshot) <> 'object' or
       new.supply_amount_krw = 0 or (new.supply_amount_krw < 0 and new.original_invoice_id is null)
    then raise check_violation using message='VAT_INVOICE_INVALID'; end if;
    if new.original_invoice_id is not null and (
      nullif(btrim(new.modification_reason),'') is null or new.original_invoice_id = new.id or
      not exists (select 1 from app.tax_invoice i where i.id=new.original_invoice_id
        and i.company_id=new.company_id and i.tax_unit_id is not distinct from new.tax_unit_id
        and i.vat_direction is not distinct from new.vat_direction
        and i.status in ('ISSUED','QUEUED','TRANSMITTED','FAILED'))
    ) then raise check_violation using message='VAT_CORRECTION_INVALID'; end if;
  end if;
  return new;
end $$;

-- Engine runs always create a new immutable draft. Only review -> filing can change status.
create function app.guard_vat_return() returns trigger language plpgsql as $$
declare
  r app.vat_return;
begin
  r := case when tg_op='DELETE' then old else new end;
  perform 1 from app.tax_unit where company_id=r.company_id and id=r.tax_unit_id for update;
  lock table app.module_closing_lock in share mode;
  if tg_op='DELETE' then
    if old.calculation_version is not null or old.status <> 'DRAFT' then
      raise check_violation using message='VAT_RETURN_FROZEN';
    end if;
  elsif tg_op='UPDATE' then
    if old.status in ('FILED','AMENDED') or
       (old.status='REVIEWED' and new.status <> 'FILED') or
       ((old.calculation_version is not null or old.status='REVIEWED') and
        (to_jsonb(new)-array['status','updated_at','updated_by','row_version']) is distinct from
        (to_jsonb(old)-array['status','updated_at','updated_by','row_version']))
    then raise check_violation using message='VAT_RETURN_FROZEN'; end if;
  elsif new.calculation_version is not null then
    if app.current_company_id() is distinct from new.company_id or
       app.current_request_id() is null or new.engine_request_id is distinct from app.current_request_id() or
       not app.can(app.current_actor_id(),'approve',jsonb_build_object('type','vat_return')) or
       not app.current_company_wide() or new.branch_id is not null or new.tax_unit_id is null
    then raise check_violation using message='VAT_CONTEXT_REQUIRED'; end if;
    if exists (select 1 from app.vat_return v where v.company_id=new.company_id
      and v.tax_unit_id=new.tax_unit_id and v.period_start <= new.period_end
      and v.period_end >= new.period_start and v.status <> 'DRAFT')
    then raise check_violation using message='VAT_RETURN_FROZEN'; end if;
  end if;
  if exists (select 1 from app.module_closing_lock m where m.company_id=r.company_id
    and m.module_type in ('SALES','PURCHASE','ACCOUNTING') and m.is_locked and m.cancelled_at is null
    and m.lock_year_month <= r.period_end and
    (m.lock_year_month + interval '1 month')::date > r.period_start)
  then raise check_violation using message='VAT_PERIOD_CLOSED'; end if;
  return r;
end $$;
create trigger guard_vat_return before insert or update or delete on app.vat_return
  for each row execute function app.guard_vat_return();

create function app.guard_vat_return_line() returns trigger language plpgsql as $$
declare
  p app.vat_return;
  r app.vat_return_line;
  parent_id uuid;
begin
  r := case when tg_op='DELETE' then old else new end;
  for parent_id in select distinct x from unnest(case when tg_op='UPDATE'
    then array[old.vat_return_id,new.vat_return_id] else array[r.vat_return_id] end) x order by x
  loop
    select * into p from app.vat_return where company_id=r.company_id and id=parent_id for update;
    if not found then raise check_violation using message='VAT_PARENT_INVALID'; end if;
    if p.status <> 'DRAFT' or (p.calculation_version is not null and
      (tg_op <> 'INSERT' or p.engine_request_id is distinct from app.current_request_id()))
    then raise check_violation using message='VAT_RETURN_FROZEN'; end if;
    if p.tax_unit_id is distinct from r.tax_unit_id or p.branch_id is distinct from r.branch_id then
      raise check_violation using message='VAT_SCOPE_INVALID';
    end if;
  end loop;
  return r;
end $$;
create trigger guard_vat_return_line before insert or update or delete on app.vat_return_line
  for each row execute function app.guard_vat_return_line();
alter function app.guard_vat_return() owner to cobil_owner;
alter function app.guard_vat_return_line() owner to cobil_owner;
revoke all on function app.guard_vat_return(), app.guard_vat_return_line() from public;
grant execute on function app.guard_vat_return(), app.guard_vat_return_line() to cobil_app;
