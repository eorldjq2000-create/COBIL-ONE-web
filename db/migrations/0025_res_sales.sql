-- 0025_res_sales.sql: PGR8-R1 자원 보강 (영업·구매·샘플)

-- 1. 구매요청(purchase_requisition 및 line) 열 보강
alter table app.purchase_requisition
  add column if not exists title text,
  add column if not exists reason text,
  add column if not exists department_id text,
  add column if not exists est_unit_price_krw bigint check(est_unit_price_krw is null or est_unit_price_krw >= 0),
  add column if not exists approval_instance_id uuid;

alter table app.purchase_requisition_line
  add column if not exists est_unit_price_krw bigint check(est_unit_price_krw is null or est_unit_price_krw >= 0);

-- 2. 견적(sales_quotation) 열 보강 및 라인 변경 시 합계 자동 재계산 트리거
alter table app.sales_quotation
  add column if not exists total_supply_krw bigint not null default 0 check(total_supply_krw >= 0),
  add column if not exists total_tax_krw bigint not null default 0 check(total_tax_krw >= 0),
  add column if not exists total_amount_krw bigint not null default 0 check(total_amount_krw >= 0),
  add column if not exists valid_until date;

create or replace function app.recompute_sales_quotation_totals() returns trigger language plpgsql as $$
declare
  v_old app.sales_quotation_line;
  v_new app.sales_quotation_line;
  v_delta record;
begin
  if tg_op <> 'INSERT' then v_old := old; end if;
  if tg_op <> 'DELETE' then v_new := new; end if;
  -- 헤더의 기존 값에 증감을 원자적으로 적용해 동시 쓰기의 합계 유실을 막는다.
  for v_delta in
    select company_id, quotation_id, sum(supply)::bigint as supply, sum(tax)::bigint as tax
    from (
      select v_old.company_id, v_old.quotation_id,
        -greatest(0, round(v_old.quantity * v_old.unit_price) - v_old.discount_amount_krw) as supply,
        -v_old.tax_amount_krw as tax
      where v_old.id is not null and v_old.cancelled_at is null
      union all
      select v_new.company_id, v_new.quotation_id,
        greatest(0, round(v_new.quantity * v_new.unit_price) - v_new.discount_amount_krw),
        v_new.tax_amount_krw
      where v_new.id is not null and v_new.cancelled_at is null
    ) changes group by company_id, quotation_id order by company_id, quotation_id
  loop
    update app.sales_quotation
    set total_supply_krw = total_supply_krw + v_delta.supply,
        total_tax_krw = total_tax_krw + v_delta.tax,
        total_amount_krw = total_amount_krw + v_delta.supply + v_delta.tax
    where company_id = v_delta.company_id and id = v_delta.quotation_id;
    if not found then raise exception '견적 회사 범위 불일치' using errcode = '23514'; end if;
  end loop;
  return coalesce(new, old);
end; $$;

-- 기존 라인이 있는 견적도 새 열이 0으로 남지 않게 이관한다.
lock table app.sales_quotation_line in share row exclusive mode;
update app.sales_quotation q set (total_supply_krw, total_tax_krw, total_amount_krw) = (
  select supply, tax, supply + tax from (
    select coalesce(sum(greatest(0, round(quantity * unit_price) - discount_amount_krw)), 0)::bigint as supply,
      coalesce(sum(tax_amount_krw), 0)::bigint as tax
    from app.sales_quotation_line l
    where l.company_id = q.company_id and l.quotation_id = q.id and l.cancelled_at is null
  ) totals
);

drop trigger if exists trg_sales_quotation_line_recompute on app.sales_quotation_line;
create trigger trg_sales_quotation_line_recompute
  after insert or update or delete on app.sales_quotation_line
  for each row execute function app.recompute_sales_quotation_totals();

-- 3. 재고 잔액 및 품목 열 보강
alter table app.stock_balance
  add column if not exists warehouse_id uuid;

-- 수불 엔진은 location_id로 잔액을 쓴다. 창고는 위치에서만 파생한다.
create or replace function app.sync_stock_balance_warehouse() returns trigger language plpgsql as $$
begin
  select warehouse_id into new.warehouse_id from app.stock_location
    where company_id = new.company_id and id = new.location_id;
  if not found then raise exception '재고 위치 회사 범위 불일치' using errcode = '23514'; end if;
  return new;
end; $$;
create trigger sync_warehouse before insert or update of company_id, location_id, warehouse_id on app.stock_balance
  for each row execute function app.sync_stock_balance_warehouse();
update app.stock_balance b set warehouse_id = l.warehouse_id from app.stock_location l
  where l.company_id = b.company_id and l.id = b.location_id;

create or replace function app.sync_location_balance_warehouses() returns trigger language plpgsql as $$
begin
  update app.stock_balance set warehouse_id = new.warehouse_id
    where company_id = new.company_id and location_id = new.id;
  return new;
end; $$;
create trigger sync_balance_warehouses after update of warehouse_id on app.stock_location
  for each row when (old.warehouse_id is distinct from new.warehouse_id)
  execute function app.sync_location_balance_warehouses();

alter table app.item
  add column if not exists safety_stock_qty numeric(20,6) not null default 0 check(safety_stock_qty >= 0);

-- 4. 샘플 요청(sample_request) 신설
create table if not exists app.sample_request (
  id uuid primary key default app.uuidv7(),
  company_id uuid not null,
  branch_id uuid,
  tax_unit_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid,
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid,
  cancelled_at timestamptz,
  cancelled_by uuid,
  cancel_reason text,
  row_version bigint not null default 1,
  document_no text not null,
  party_id uuid not null,
  item_id uuid not null,
  quantity numeric(20,6) not null check(quantity > 0),
  requested_on date not null,
  status text not null default 'DRAFT' check(status in ('DRAFT','REQUESTED','SHIPPED','CLOSED','CANCELLED')),
  memo text,
  check ((cancelled_at is null and cancelled_by is null and cancel_reason is null)
      or (cancelled_at is not null and cancelled_by is not null and nullif(btrim(cancel_reason), '') is not null)),
  unique nulls not distinct(company_id, tax_unit_id, document_no),
  foreign key(company_id) references app.company(id),
  foreign key(company_id, party_id) references app.party(company_id, id),
  foreign key(company_id, item_id) references app.item(company_id, id)
);

create unique index if not exists uq_sample_request_scope on app.sample_request(company_id, id);

create or replace function app.validate_sample_request_scope() returns trigger language plpgsql as $$
begin
  if not exists(select 1 from app.party where company_id = new.company_id and id = new.party_id)
    or not exists(select 1 from app.item where company_id = new.company_id and id = new.item_id) then
    raise exception '샘플 거래처 또는 품목 회사 범위 불일치' using errcode = '23514';
  end if;
  return new;
end; $$;
create trigger validate_references before insert or update of company_id, party_id, item_id on app.sample_request
  for each row execute function app.validate_sample_request_scope();

create trigger enforce_scope before insert or update on app.sample_request
  for each row execute function app.enforce_scope_company();

create trigger touch_audit before update on app.sample_request
  for each row execute function app.touch_audit_columns();

create trigger audit_mutation after insert or update or delete on app.sample_request
  for each row execute function app.record_audit_event();

alter table app.sample_request enable row level security;
alter table app.sample_request force row level security;

drop policy if exists company_branch_scope on app.sample_request;
create policy company_branch_scope on app.sample_request
  using (
    company_id = app.current_company_id()
    and (branch_id is null or app.current_company_wide() or branch_id = any(app.current_allowed_branch_ids()))
  )
  with check (
    company_id = app.current_company_id()
    and (branch_id is null or app.current_company_wide() or branch_id = any(app.current_allowed_branch_ids()))
  );

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'cobil_app') then
    grant select, insert, update, delete on app.sample_request to cobil_app;
  end if;
end $$;
