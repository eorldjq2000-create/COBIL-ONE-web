-- 코빌원 PostgreSQL 16 스키마 초안 (v2 적대 검수 반영판)
-- 기준: 00_ADR.md, 01_domain_map.md, schema_x_anti.md
-- 실행 전제: 빈 DB 또는 전용 app 스키마. 확장·함수·테이블·트리거·RLS까지 한 번에 생성한다.

begin;

-- ==============================================================================
-- 0. 롤 분리 DDL (소유자 롤 cobil_owner, 로그인 앱 롤 cobil_app)
-- ==============================================================================
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'cobil_owner') then
    create role cobil_owner nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'cobil_app') then
    create role cobil_app with login password 'cobil_app_secret' nosuperuser nobypassrls nocreatedb nocreaterole;
  else
    alter role cobil_app with login password 'cobil_app_secret' nosuperuser nobypassrls nocreatedb nocreaterole;
  end if;
end $$;

create extension if not exists pgcrypto;
create schema if not exists app;
alter schema app owner to cobil_owner;
set search_path = app, public;

-- UUIDv7: 48비트 밀리초 시각 + version 7 + RFC 4122 variant + 난수.
create or replace function app.uuidv7()
returns uuid
language plpgsql
volatile
as $$
declare
  ts_hex text;
  rnd text;
  variant_nibble text;
begin
  ts_hex := lpad(to_hex(floor(extract(epoch from clock_timestamp()) * 1000)::bigint), 12, '0');
  rnd := encode(public.gen_random_bytes(10), 'hex');
  variant_nibble := substr('89ab', (get_byte(public.gen_random_bytes(1), 0) % 4) + 1, 1);
  return (ts_hex || '7' || substr(rnd, 1, 3) || variant_nibble || substr(rnd, 4, 15))::uuid;
end;
$$;

-- 요청 컨텍스트 테이블 (begin_request 가 생성한 요청 행 및 검증 키)
create table app.request_context (
  id uuid primary key default app.uuidv7(),
  company_id uuid not null,
  user_id uuid not null,
  branch_id uuid,
  impersonator_id uuid,
  impersonation_session_id uuid,
  created_at timestamptz not null default clock_timestamp()
);

-- ==============================================================================
-- 1. 테넌트 및 기본 조직
-- ==============================================================================
create table app.company (
  id uuid primary key default app.uuidv7(),
  company_code text not null,
  legal_name text not null,
  business_number text,
  base_currency char(3) not null default 'KRW',
  timezone text not null default 'Asia/Seoul',
  status text not null default 'ACTIVE' check (status in ('ACTIVE','SUSPENDED','TERMINATING','RETAINED','DESTROYED')),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint uq_company_code unique (company_code)
);

create table app.tax_unit (
  id uuid primary key default app.uuidv7(),
  company_id uuid not null references app.company(id),
  code text not null,
  name text not null,
  business_number text not null,
  status text not null default 'ACTIVE' check (status in ('ACTIVE','INACTIVE')),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique (company_id, id),
  unique (company_id, code)
);

create table app.branch (
  id uuid primary key default app.uuidv7(),
  company_id uuid not null references app.company(id),
  tax_unit_id uuid,
  code text not null,
  name text not null,
  status text not null default 'ACTIVE' check (status in ('ACTIVE','INACTIVE')),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  unique (company_id, id),
  unique (company_id, code),
  foreign key (company_id, tax_unit_id) references app.tax_unit(company_id, id)
);

-- 지점 이동/전배 이력 테이블
create table app.branch_transfer (
  company_id uuid not null references app.company(id),
  branch_id uuid,
  tax_unit_id uuid,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  created_by uuid,
  updated_by uuid,
  row_version integer not null default 1,
  cancelled_at timestamptz,
  cancelled_by uuid,
  cancel_reason text,
  id uuid primary key default app.uuidv7(),
  employee_id uuid not null,
  from_branch_id uuid,
  to_branch_id uuid not null,
  transfer_date date not null,
  effective_date date not null,
  reason text,
  approved_by uuid,
  status text not null default 'COMPLETED' check(status in ('REQUESTED','APPROVED','COMPLETED','CANCELLED'))
);

-- 모든 업무 테이블이 복제해 쓰는 공통 회사 범위·취소·감사 열.
create table app._record_template (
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
  check ((cancelled_at is null and cancelled_by is null and cancel_reason is null)
      or (cancelled_at is not null and cancelled_by is not null and nullif(btrim(cancel_reason), '') is not null))
);

-- 공통 설정은 한 테이블만 사용한다. (allow_negative_stock 등)
create table app.company_setting (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  setting_key text not null,
  value jsonb not null,
  effective_from timestamptz not null default clock_timestamp(),
  effective_to timestamptz,
  unique (company_id, setting_key, effective_from),
  check (effective_to is null or effective_to > effective_from)
);

-- 조직·사용자·권한
create table app.org_unit (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  parent_id uuid,
  code text not null,
  name text not null,
  status text not null default 'ACTIVE',
  unique(company_id, code)
);

create table app.member (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  auth_user_id uuid not null,
  display_name text not null,
  status text not null default 'ACTIVE',
  unique(company_id, auth_user_id)
);

create table app.membership (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  member_id uuid not null,
  org_unit_id uuid,
  valid_from date not null,
  valid_to date,
  status text not null default 'INVITED' check(status in ('INVITED','ACTIVE','SUSPENDED','ENDED')),
  check(valid_to is null or valid_to >= valid_from)
);

create table app.role_grade (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  code text not null,
  rank_no integer not null,
  name text not null,
  unique(company_id, code),
  unique(company_id, rank_no)
);

create table app.permission_grant (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  member_id uuid not null,
  role_grade_id uuid,
  action text not null,
  resource_type text not null,
  scope_type text not null check(scope_type in ('COMPANY','BRANCH','ORG','SELF')),
  scope_id uuid,
  valid_from timestamptz not null default clock_timestamp(),
  valid_to timestamptz
);

-- 문서번호 순번 범위 (회사·사업장·문서종류·회계연도)
create table app.document_sequence (
  id uuid primary key default app.uuidv7(),
  company_id uuid not null references app.company(id),
  tax_unit_id uuid,
  document_type text not null,
  fiscal_year integer not null check(fiscal_year between 1900 and 9999),
  prefix text not null default '',
  next_value bigint not null default 1 check(next_value > 0),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  constraint uq_document_sequence_scope unique nulls not distinct(company_id, tax_unit_id, document_type, fiscal_year),
  foreign key (company_id, tax_unit_id) references app.tax_unit(company_id, id)
);

create or replace function app.next_document_number(p_company_id uuid, p_tax_unit_id uuid, p_document_type text, p_fiscal_year integer, p_prefix text default '')
returns text language plpgsql volatile as $$
declare
  v_no bigint;
  v_prefix text;
begin
  if p_company_id is null or nullif(btrim(p_document_type), '') is null then
    raise exception '문서번호 범위가 비었습니다';
  end if;
  insert into app.document_sequence(company_id, tax_unit_id, document_type, fiscal_year, prefix, next_value)
  values(p_company_id, p_tax_unit_id, upper(btrim(p_document_type)), p_fiscal_year, coalesce(p_prefix,''), 2)
  on conflict on constraint uq_document_sequence_scope do update
    set next_value = app.document_sequence.next_value + 1, updated_at = clock_timestamp()
  returning next_value - 1, prefix into v_no, v_prefix;
  return v_prefix || lpad(v_no::text, 8, '0');
end;
$$;

-- ==============================================================================
-- 2. 거래처·품목·기준정보
-- ==============================================================================
create table app.party (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  party_code text not null,
  legal_name text not null,
  trade_name text,
  normalized_name text not null,
  tax_number text,
  status text not null default 'ACTIVE',
  unique(company_id, party_code)
);

create table app.party_site (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  party_id uuid not null,
  site_code text not null,
  name text not null,
  address jsonb not null default '{}'::jsonb,
  valid_from date not null,
  valid_to date
);

create table app.party_contact (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  party_id uuid not null,
  name text not null,
  email_ciphertext bytea,
  phone_ciphertext bytea,
  masked_contact text,
  valid_from date not null,
  valid_to date
);

create table app.party_bank_account (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  party_id uuid not null,
  bank_code text not null,
  account_ciphertext bytea not null,
  account_hmac bytea not null,
  masked_account text not null,
  key_version text not null,
  status text not null default 'PENDING' check(status in ('PENDING','VERIFIED','ACTIVE','REVOKED'))
);

create table app.party_role (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  party_id uuid not null,
  role_type text not null check(role_type in ('CUSTOMER','SUPPLIER','SUBCONTRACTOR','CARRIER')),
  valid_from date not null,
  valid_to date,
  unique(company_id, party_id, role_type, valid_from)
);

create table app.uom (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  code text not null,
  name text not null,
  dimension text not null,
  precision_scale smallint not null default 6,
  unique(company_id, code)
);

create table app.uom_conversion (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  from_uom_id uuid not null,
  to_uom_id uuid not null,
  numerator bigint not null check(numerator > 0),
  denominator bigint not null check(denominator > 0),
  unique(company_id, from_uom_id, to_uom_id)
);

create table app.item_template (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  code text not null,
  name text not null,
  item_type text not null,
  status text not null default 'DRAFT',
  unique(company_id, code)
);

-- 품목: 안전재고 및 조달 리드타임 열 보강
create table app.item (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  item_template_id uuid,
  sku text not null,
  name text not null,
  base_uom_id uuid not null,
  safety_stock numeric(20,6) not null default 0,
  lead_time_days integer not null default 0 check(lead_time_days >= 0),
  tracking_type text not null default 'NONE' check(tracking_type in ('NONE','LOT','SERIAL')),
  status text not null default 'DRAFT' check(status in ('DRAFT','ACTIVE','DISCONTINUED')),
  unique(company_id, sku)
);

create table app.item_barcode (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  item_id uuid not null,
  barcode text not null,
  valid_from date not null,
  valid_to date,
  unique(company_id, barcode)
);

create table app.tax_code (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  code text not null,
  name text not null,
  rate numeric(9,6) not null,
  deductible boolean not null default true,
  valid_from date not null,
  valid_to date,
  source text not null,
  unique(company_id, code, valid_from)
);

create table app.price_list (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  code text not null,
  name text not null,
  currency_code char(3) not null,
  status text not null default 'DRAFT',
  valid_from date not null,
  valid_to date,
  unique(company_id, code, valid_from)
);

create table app.price_rule (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  price_list_id uuid not null,
  item_id uuid not null,
  party_id uuid,
  min_quantity numeric(20,6) not null default 0,
  unit_price numeric(20,4) not null check(unit_price >= 0),
  valid_from date not null,
  valid_to date
);

-- ==============================================================================
-- 3. CRM 및 영업 (영업목표, 수주 열 보강, 유일키 사업장 범위 일치)
-- ==============================================================================
create table app.sales_target (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  target_year integer not null check(target_year between 1900 and 9999),
  target_period text not null,
  member_id uuid,
  org_unit_id uuid,
  target_amount_krw bigint not null check(target_amount_krw >= 0),
  achieved_amount_krw bigint not null default 0 check(achieved_amount_krw >= 0),
  status text not null default 'ACTIVE',
  unique(company_id, target_year, target_period, member_id, org_unit_id)
);

create table app.crm_lead (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  lead_no text not null,
  name text not null,
  normalized_email text,
  source text,
  status text not null default 'NEW' check(status in ('NEW','QUALIFIED','CONVERTED','LOST')),
  converted_party_id uuid,
  idempotency_key text,
  unique nulls not distinct(company_id, tax_unit_id, lead_no),
  unique(company_id, idempotency_key)
);

create table app.crm_activity (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  lead_id uuid,
  opportunity_id uuid,
  activity_type text not null,
  occurred_at timestamptz not null,
  summary text not null
);

create table app.crm_opportunity (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  opportunity_no text not null,
  lead_id uuid,
  party_id uuid,
  stage text not null,
  probability numeric(5,2) not null default 0 check(probability between 0 and 100),
  expected_amount_krw bigint not null default 0,
  status text not null default 'OPEN' check(status in ('OPEN','WON','LOST','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, opportunity_no)
);

create table app.crm_stage_history (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  opportunity_id uuid not null,
  from_stage text,
  to_stage text not null,
  probability numeric(5,2) not null,
  changed_at timestamptz not null default clock_timestamp()
);

create table app.sales_quotation (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  party_id uuid not null,
  opportunity_id uuid,
  quotation_date date not null,
  currency_code char(3) not null default 'KRW',
  exchange_rate numeric(20,10),
  exchange_rate_source text,
  exchange_rate_date date,
  status text not null default 'DRAFT' check(status in ('DRAFT','SENT','ACCEPTED','REJECTED','EXPIRED','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

create table app.sales_quotation_line (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  quotation_id uuid not null,
  line_no integer not null,
  item_id uuid not null,
  quantity numeric(20,6) not null check(quantity > 0),
  unit_price numeric(20,4) not null check(unit_price >= 0),
  discount_amount_krw bigint not null default 0,
  tax_amount_krw bigint not null default 0,
  unique(company_id, quotation_id, line_no)
);

create table app.sales_contract (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  party_id uuid not null,
  quotation_id uuid,
  starts_on date not null,
  ends_on date,
  status text not null default 'DRAFT' check(status in ('DRAFT','ACTIVE','SUSPENDED','TERMINATED','EXPIRED','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no),
  check(ends_on is null or ends_on >= starts_on)
);

-- 수주: 공급가·부가세·합계·납기·배송지·수령인 열 보강
create table app.sales_order (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  party_id uuid not null,
  contract_id uuid,
  order_date date not null,
  delivery_due_date date,
  shipping_address jsonb not null default '{}'::jsonb,
  recipient_name text,
  currency_code char(3) not null default 'KRW',
  exchange_rate numeric(20,10),
  exchange_rate_source text,
  exchange_rate_date date,
  supply_amount_krw bigint not null default 0 check(supply_amount_krw >= 0),
  tax_amount_krw bigint not null default 0 check(tax_amount_krw >= 0),
  total_amount_krw bigint not null default 0 check(total_amount_krw >= 0),
  status text not null default 'DRAFT' check(status in ('DRAFT','APPROVED','PARTIALLY_FULFILLED','FULFILLED','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

-- 수주 라인: 납기·공급가액 열 보강
create table app.sales_order_line (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  sales_order_id uuid not null,
  line_no integer not null,
  item_id uuid not null,
  quantity numeric(20,6) not null check(quantity > 0),
  unit_price numeric(20,4) not null check(unit_price >= 0),
  supply_amount_krw bigint not null default 0 check(supply_amount_krw >= 0),
  tax_code text,
  tax_rate numeric(9,6),
  tax_amount_krw bigint not null default 0 check(tax_amount_krw >= 0),
  delivery_due_date date,
  unique(company_id, sales_order_id, line_no)
);

create table app.sales_fulfillment_link (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  sales_order_line_id uuid not null,
  source_type text not null,
  source_id uuid not null,
  fulfilled_quantity numeric(20,6) not null check(fulfilled_quantity > 0),
  unique(company_id, source_type, source_id, sales_order_line_id)
);

create table app.sales_return (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  sales_order_id uuid not null,
  requested_on date not null,
  status text not null default 'REQUESTED' check(status in ('REQUESTED','APPROVED','RECEIVED','REFUNDED','CLOSED','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

create table app.sales_return_line (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  sales_return_id uuid not null,
  sales_order_line_id uuid not null,
  quantity numeric(20,6) not null check(quantity > 0),
  reason text not null
);

-- ==============================================================================
-- 4. 구매 및 발주추천 큐 (열 보강, 유일키 일치)
-- ==============================================================================
create table app.purchase_recommendation_queue (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  item_id uuid not null,
  recommended_supplier_id uuid,
  recommended_quantity numeric(20,6) not null check(recommended_quantity > 0),
  requirement_date date not null,
  basis_mrp_id uuid,
  reason text,
  status text not null default 'PENDING' check(status in ('PENDING','APPROVED','REJECTED','ORDERED')),
  purchase_order_id uuid
);

create table app.purchase_requisition (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  request_date date not null,
  status text not null default 'DRAFT' check(status in ('DRAFT','SUBMITTED','APPROVED','REJECTED','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

create table app.purchase_requisition_line (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  requisition_id uuid not null,
  line_no integer not null,
  item_id uuid not null,
  quantity numeric(20,6) not null check(quantity > 0),
  required_on date,
  unique(company_id, requisition_id, line_no)
);

create table app.request_for_quote (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  requisition_id uuid,
  closes_at timestamptz,
  status text not null default 'DRAFT',
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

create table app.supplier_quote (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  rfq_id uuid not null,
  supplier_id uuid not null,
  currency_code char(3) not null,
  quoted_at timestamptz not null,
  status text not null default 'RECEIVED'
);

-- 발주: 입고 예정일·납품 창고·공급가·부가세·합계 열 보강
create table app.purchase_order (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  supplier_id uuid not null,
  order_date date not null,
  expected_receipt_date date,
  warehouse_id uuid,
  currency_code char(3) not null default 'KRW',
  exchange_rate numeric(20,10),
  supply_amount_krw bigint not null default 0 check(supply_amount_krw >= 0),
  tax_amount_krw bigint not null default 0 check(tax_amount_krw >= 0),
  total_amount_krw bigint not null default 0 check(total_amount_krw >= 0),
  status text not null default 'DRAFT' check(status in ('DRAFT','ISSUED','PARTIALLY_RECEIVED','RECEIVED','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

create table app.purchase_order_line (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  purchase_order_id uuid not null,
  line_no integer not null,
  item_id uuid not null,
  quantity numeric(20,6) not null check(quantity > 0),
  unit_price numeric(20,4) not null check(unit_price >= 0),
  supply_amount_krw bigint not null default 0 check(supply_amount_krw >= 0),
  tax_amount_krw bigint not null default 0 check(tax_amount_krw >= 0),
  unique(company_id, purchase_order_id, line_no)
);

create table app.goods_receipt (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  purchase_order_id uuid not null,
  received_on date not null,
  status text not null default 'PENDING_QC' check(status in ('PENDING_QC','ACCEPTED','REJECTED','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

-- 입고 라인: 불합격 사유·위치 열 보강
create table app.goods_receipt_line (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  goods_receipt_id uuid not null,
  purchase_order_line_id uuid not null,
  item_id uuid not null,
  received_quantity numeric(20,6) not null check(received_quantity > 0),
  accepted_quantity numeric(20,6) not null default 0,
  rejected_quantity numeric(20,6) not null default 0,
  rejection_reason text,
  location_id uuid,
  check(accepted_quantity + rejected_quantity <= received_quantity)
);

create table app.purchase_match (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  purchase_order_line_id uuid not null,
  goods_receipt_line_id uuid,
  invoice_line_id uuid,
  matched_quantity numeric(20,6) not null,
  matched_amount_krw bigint not null,
  status text not null default 'MATCHED'
);

-- ==============================================================================
-- 5. 재고·창고 및 ABC-XYZ 분석 스냅샷
-- ==============================================================================
create table app.warehouse (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  code text not null,
  name text not null,
  warehouse_type text not null default 'INTERNAL',
  status text not null default 'ACTIVE',
  unique(company_id, code)
);

create table app.stock_location (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  warehouse_id uuid not null,
  parent_id uuid,
  code text not null,
  name text not null,
  location_type text not null check(location_type in ('INTERNAL','TRANSIT','QC','SUBCONTRACT','CUSTOMER','SCRAP')),
  unique(company_id, warehouse_id, code)
);

create table app.inventory_lot (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  item_id uuid not null,
  lot_no text not null,
  manufactured_on date,
  expires_on date,
  status text not null default 'AVAILABLE' check(status in ('AVAILABLE','HOLD','EXPIRED','RECALLED')),
  unique(company_id, item_id, lot_no)
);

create table app.inventory_serial (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  item_id uuid not null,
  serial_no text not null,
  lot_id uuid,
  status text not null default 'AVAILABLE',
  unique(company_id, item_id, serial_no)
);

-- 수불: 단가·금액 열 보강
create table app.stock_movement (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  movement_no text not null,
  item_id uuid not null,
  from_location_id uuid,
  to_location_id uuid,
  quantity numeric(20,6) not null check(quantity > 0),
  unit_price numeric(20,4) not null default 0 check(unit_price >= 0),
  amount_krw bigint not null default 0 check(amount_krw >= 0),
  movement_date date not null,
  movement_type text not null,
  source_type text not null,
  source_id uuid not null,
  status text not null default 'PENDING' check(status in ('PENDING','POSTED')),
  correction_of_id uuid,
  idempotency_key text not null,
  unique nulls not distinct(company_id, tax_unit_id, movement_no),
  unique(company_id, idempotency_key),
  check(from_location_id is distinct from to_location_id)
);

create table app.stock_movement_allocation (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  stock_movement_id uuid not null,
  lot_id uuid,
  serial_id uuid,
  quantity numeric(20,6) not null check(quantity > 0)
);

-- 재고 잔액 테이블: 품목·위치·LOT·시리얼 단위 현재고, 예약, 보류 수량 관리
create table app.stock_balance (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  item_id uuid not null,
  location_id uuid not null,
  lot_id uuid,
  serial_id uuid,
  on_hand numeric(20,6) not null default 0,
  reserved numeric(20,6) not null default 0,
  hold numeric(20,6) not null default 0,
  unique nulls not distinct(company_id, item_id, location_id, lot_id, serial_id)
);

create table app.inventory_valuation_layer (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  stock_movement_id uuid not null,
  item_id uuid not null,
  quantity numeric(20,6) not null,
  unit_cost_krw numeric(20,4) not null,
  total_cost_krw bigint not null,
  method text not null check(method in ('FIFO','MOVING_AVERAGE','STANDARD')),
  correction_of_id uuid
);

create table app.inventory_reservation (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  item_id uuid not null,
  location_id uuid not null,
  source_type text not null,
  source_id uuid not null,
  quantity numeric(20,6) not null check(quantity > 0),
  status text not null default 'ACTIVE' check(status in ('ACTIVE','RELEASED','CONSUMED'))
);

create table app.inventory_count (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  warehouse_id uuid not null,
  count_date date not null,
  status text not null default 'DRAFT' check(status in ('DRAFT','COUNTING','APPROVED','POSTED','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

create table app.inventory_count_line (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  inventory_count_id uuid not null,
  item_id uuid not null,
  location_id uuid not null,
  lot_id uuid,
  system_quantity numeric(20,6) not null,
  counted_quantity numeric(20,6),
  unique(company_id, inventory_count_id, item_id, location_id, lot_id)
);

-- ABC-XYZ 재고 등급 분류 스냅샷
create table app.abc_xyz_analysis (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  analysis_date date not null,
  item_id uuid not null,
  abc_class char(1) not null check(abc_class in ('A','B','C')),
  xyz_class char(1) not null check(xyz_class in ('X','Y','Z')),
  sales_revenue_krw bigint not null default 0 check(sales_revenue_krw >= 0),
  cv_score numeric(10,4),
  run_params jsonb not null default '{}'::jsonb,
  unique(company_id, analysis_date, item_id)
);

-- ==============================================================================
-- 6. 물류
-- ==============================================================================
create table app.carrier (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  party_id uuid not null,
  code text not null,
  status text not null default 'ACTIVE',
  unique(company_id, code)
);

create table app.vehicle (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  plate_no text not null,
  capacity numeric(20,6),
  status text not null default 'ACTIVE',
  unique(company_id, plate_no)
);

create table app.driver (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  member_id uuid,
  name text not null,
  phone_ciphertext bytea,
  status text not null default 'ACTIVE'
);

create table app.shipment (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  carrier_id uuid,
  sales_order_id uuid,
  tracking_no text,
  shipped_at timestamptz,
  delivered_at timestamptz,
  status text not null default 'PLANNED' check(status in ('PLANNED','INSTRUCTED','PICKED','SHIPPED','DELIVERED','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no),
  unique nulls not distinct(company_id, carrier_id, tracking_no)
);

create table app.shipment_line (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  shipment_id uuid not null,
  sales_order_line_id uuid,
  item_id uuid not null,
  quantity numeric(20,6) not null check(quantity > 0)
);

create table app.dispatch_sheet (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  vehicle_id uuid,
  driver_id uuid,
  dispatch_date date not null,
  status text not null default 'DRAFT' check(status in ('DRAFT','RELEASED','CLOSED','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

create table app.freight_cost (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  shipment_id uuid not null,
  amount_krw bigint not null check(amount_krw >= 0),
  cost_type text not null,
  status text not null default 'ESTIMATED' check(status in ('ESTIMATED','CONFIRMED','ADJUSTED','CANCELLED'))
);

create table app.parcel_contract (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  carrier_id uuid not null,
  contract_code text not null,
  starts_on date not null,
  ends_on date,
  status text not null default 'ACTIVE',
  unique(company_id, contract_code)
);

create table app.parcel_issue (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  shipment_id uuid,
  external_key text,
  issue_type text not null,
  status text not null default 'OPEN' check(status in ('OPEN','RETRYING','RESOLVED','FAILED','CANCELLED')),
  attempt_count integer not null default 0,
  unique(company_id, external_key)
);

-- ==============================================================================
-- 7. 생산·계획·외주·금형·설비 (CRP, 금형·설비 유지)
-- ==============================================================================
create table app.bom (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  item_id uuid not null,
  revision text not null,
  valid_from date not null,
  valid_to date,
  yield_rate numeric(12,6) not null default 1,
  status text not null default 'DRAFT' check(status in ('DRAFT','APPROVED','OBSOLETE')),
  unique(company_id, item_id, revision)
);

create table app.bom_component (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  bom_id uuid not null,
  component_item_id uuid not null,
  quantity numeric(20,6) not null check(quantity > 0),
  scrap_rate numeric(9,6) not null default 0,
  substitute_group text
);

create table app.routing (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  code text not null,
  revision text not null,
  status text not null default 'DRAFT',
  unique(company_id, code, revision)
);

create table app.routing_operation (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  routing_id uuid not null,
  sequence_no integer not null,
  operation_code text not null,
  work_center_id uuid,
  setup_minutes numeric(20,4) not null default 0,
  run_minutes numeric(20,4) not null default 0,
  unique(company_id, routing_id, sequence_no)
);

create table app.production_order (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  item_id uuid not null,
  bom_id uuid not null,
  routing_id uuid,
  planned_quantity numeric(20,6) not null check(planned_quantity > 0),
  due_date date,
  status text not null default 'PLANNED' check(status in ('PLANNED','RELEASED','IN_PROGRESS','COMPLETED','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

create table app.production_operation (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  production_order_id uuid not null,
  operation_no integer not null,
  started_at timestamptz,
  ended_at timestamptz,
  labor_minutes numeric(20,4),
  status text not null default 'PENDING',
  unique(company_id, production_order_id, operation_no)
);

create table app.production_material (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  production_order_id uuid not null,
  item_id uuid not null,
  planned_quantity numeric(20,6) not null,
  actual_quantity numeric(20,6),
  stock_movement_id uuid
);

create table app.production_output (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  production_order_id uuid not null,
  item_id uuid not null,
  output_type text not null check(output_type in ('PRODUCT','BYPRODUCT','SCRAP')),
  quantity numeric(20,6) not null check(quantity > 0),
  stock_movement_id uuid
);

create table app.wip_event (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  production_order_id uuid not null,
  event_type text not null,
  amount_krw bigint not null,
  occurred_at timestamptz not null,
  source_type text not null,
  source_id uuid not null
);

create table app.cost_run (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  period_start date not null,
  period_end date not null,
  input_snapshot jsonb not null,
  formula_version text not null,
  status text not null default 'DRAFT' check(status in ('DRAFT','CALCULATED','POSTED','FAILED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

create table app.cost_component (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  cost_run_id uuid not null,
  production_order_id uuid,
  component_type text not null check(component_type in ('MATERIAL','LABOR','EXPENSE','OVERHEAD')),
  amount_krw bigint not null,
  allocation_basis jsonb not null default '{}'::jsonb
);

create table app.engineering_change_order (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  title text not null,
  effective_on date,
  status text not null default 'DRAFT' check(status in ('DRAFT','IMPACT_REVIEW','APPROVED','EFFECTIVE','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

create table app.eco_impact (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  eco_id uuid not null,
  resource_type text not null,
  resource_id uuid not null,
  impact jsonb not null
);

create table app.drawing_revision (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  eco_id uuid,
  item_id uuid not null,
  drawing_no text not null,
  revision text not null,
  file_object_id uuid,
  status text not null default 'DRAFT',
  unique(company_id, drawing_no, revision)
);

create table app.demand_forecast (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  version_no text not null,
  basis_at timestamptz not null,
  algorithm_version text not null,
  status text not null default 'DRAFT',
  unique(company_id, version_no)
);

create table app.forecast_bucket (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  forecast_id uuid not null,
  item_id uuid not null,
  bucket_date date not null,
  quantity numeric(20,6) not null,
  confidence numeric(5,2),
  unique(company_id, forecast_id, item_id, bucket_date)
);

create table app.mps_plan (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  version_no text not null,
  forecast_id uuid,
  horizon_start date not null,
  horizon_end date not null,
  status text not null default 'DRAFT' check(status in ('DRAFT','RUNNING','CALCULATED','FROZEN','RELEASED','FAILED')),
  unique(company_id, version_no)
);

create table app.mps_item (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  mps_plan_id uuid not null,
  item_id uuid not null,
  bucket_date date not null,
  planned_quantity numeric(20,6) not null,
  unique(company_id, mps_plan_id, item_id, bucket_date)
);

create table app.mrp_run (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  mps_plan_id uuid,
  idempotency_key text not null,
  basis_at timestamptz not null,
  input_snapshot jsonb not null,
  status text not null default 'RUNNING',
  unique(company_id, idempotency_key)
);

create table app.mrp_requirement (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  mrp_run_id uuid not null,
  item_id uuid not null,
  requirement_date date not null,
  gross_quantity numeric(20,6) not null,
  net_quantity numeric(20,6) not null,
  proposed_action text not null
);

-- CRP (능력소요계획) 유지
create table app.crp_run (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  mrp_run_id uuid,
  idempotency_key text not null,
  basis_at timestamptz not null,
  status text not null default 'RUNNING',
  unique(company_id, idempotency_key)
);

create table app.crp_load (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  crp_run_id uuid not null,
  work_center_id uuid not null,
  bucket_date date not null,
  capacity_minutes numeric(20,4) not null,
  load_minutes numeric(20,4) not null,
  unique(company_id, crp_run_id, work_center_id, bucket_date)
);

create table app.subcontract_order (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  subcontractor_id uuid not null,
  order_date date not null,
  status text not null default 'DRAFT' check(status in ('DRAFT','ISSUED','MATERIAL_ISSUED','PARTIALLY_RECEIVED','RECEIVED','SETTLED','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

create table app.subcontract_order_line (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  subcontract_order_id uuid not null,
  item_id uuid not null,
  quantity numeric(20,6) not null check(quantity > 0),
  unit_price numeric(20,4) not null default 0
);

create table app.subcontract_material_issue (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  subcontract_order_id uuid not null,
  stock_movement_id uuid not null,
  issued_quantity numeric(20,6) not null check(issued_quantity > 0)
);

create table app.subcontract_receipt (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  subcontract_order_id uuid not null,
  goods_receipt_id uuid,
  received_quantity numeric(20,6) not null check(received_quantity > 0),
  received_on date not null
);

create table app.subcontract_settlement (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  subcontract_order_id uuid not null,
  amount_krw bigint not null,
  settled_on date not null,
  journal_entry_id uuid,
  unique(company_id, subcontract_order_id, settled_on)
);

-- 금형·설비 유지
create table app.equipment (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  code text not null,
  name text not null,
  equipment_type text not null,
  status text not null default 'ACTIVE' check(status in ('ACTIVE','DOWN','RETIRED')),
  unique(company_id, code)
);

create table app.tooling (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  code text not null,
  name text not null,
  life_shots bigint check(life_shots is null or life_shots >= 0),
  current_shots bigint not null default 0 check(current_shots >= 0),
  status text not null default 'ACTIVE',
  unique(company_id, code)
);

create table app.maintenance_plan (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  equipment_id uuid,
  tooling_id uuid,
  cycle_type text not null,
  cycle_value numeric(20,4) not null check(cycle_value > 0),
  next_due_at timestamptz,
  status text not null default 'ACTIVE'
);

create table app.maintenance_work_order (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  maintenance_plan_id uuid,
  equipment_id uuid,
  tooling_id uuid,
  scheduled_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  status text not null default 'PLANNED' check(status in ('PLANNED','RELEASED','IN_PROGRESS','COMPLETED','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

create table app.downtime_event (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  equipment_id uuid not null,
  started_at timestamptz not null,
  ended_at timestamptz,
  reason_code text not null,
  check(ended_at is null or ended_at > started_at)
);

create table app.maintenance_cost (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  maintenance_work_order_id uuid not null,
  cost_type text not null,
  amount_krw bigint not null check(amount_krw >= 0),
  source_type text,
  source_id uuid
);

-- ==============================================================================
-- 8. 품질 및 품질 클레임
-- ==============================================================================
create table app.quality_spec (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  item_id uuid not null,
  revision text not null,
  valid_from date not null,
  valid_to date,
  sampling_plan jsonb not null,
  status text not null default 'DRAFT',
  unique(company_id, item_id, revision)
);

create table app.quality_spec_item (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  quality_spec_id uuid not null,
  sequence_no integer not null,
  characteristic text not null,
  lower_limit numeric(20,6),
  upper_limit numeric(20,6),
  unique(company_id, quality_spec_id, sequence_no)
);

create table app.quality_inspection (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  quality_spec_id uuid not null,
  source_type text not null,
  source_id uuid not null,
  lot_id uuid,
  status text not null default 'PLANNED' check(status in ('PLANNED','IN_PROGRESS','PASSED','FAILED','CONCESSION','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

create table app.quality_result (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  inspection_id uuid not null,
  spec_item_id uuid not null,
  measured_value numeric(20,6),
  text_value text,
  passed boolean,
  unique(company_id, inspection_id, spec_item_id)
);

create table app.nonconformance (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  inspection_id uuid,
  lot_id uuid,
  description text not null,
  status text not null default 'OPEN' check(status in ('OPEN','INVESTIGATING','CAPA','CLOSED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

create table app.capa (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  nonconformance_id uuid,
  root_cause text,
  action_plan text,
  status text not null default 'OPEN' check(status in ('OPEN','IMPLEMENTED','VERIFIED','CLOSED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

create table app.quality_hold (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  lot_id uuid not null,
  reason text not null,
  placed_at timestamptz not null default clock_timestamp(),
  released_at timestamptz,
  released_by uuid
);

create table app.calibration (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  instrument_code text not null,
  calibrated_on date not null,
  due_on date not null,
  result text not null,
  certificate_file_id uuid,
  check(due_on >= calibrated_on)
);

create table app.quality_certificate (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  certificate_no text not null,
  source_type text not null,
  source_id uuid not null,
  issued_on date not null,
  file_object_id uuid,
  unique nulls not distinct(company_id, tax_unit_id, certificate_no)
);

-- 고객 및 공급사 품질 클레임
create table app.quality_claim (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  claim_no text not null,
  claim_type text not null check(claim_type in ('CUSTOMER','SUPPLIER')),
  party_id uuid not null,
  item_id uuid,
  lot_id uuid,
  source_doc_type text,
  source_doc_id uuid,
  defect_description text not null,
  claimed_amount_krw bigint not null default 0 check(claimed_amount_krw >= 0),
  status text not null default 'RECEIVED' check(status in ('RECEIVED','INVESTIGATING','ACCEPTED','REJECTED','RESOLVED','CLOSED')),
  capa_id uuid,
  unique nulls not distinct(company_id, tax_unit_id, claim_no)
);

-- ==============================================================================
-- 9. 회계·세무·마감잠금·아웃박스
-- ==============================================================================
create table app.fiscal_year (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  year_code text not null,
  starts_on date not null,
  ends_on date not null,
  status text not null default 'OPEN' check(status in ('OPEN','CLOSED')),
  unique(company_id, year_code),
  check(ends_on >= starts_on)
);

create table app.accounting_period (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  fiscal_year_id uuid not null,
  period_no integer not null,
  starts_on date not null,
  ends_on date not null,
  status text not null default 'OPEN' check(status in ('OPEN','CLOSED')),
  closed_at timestamptz,
  closed_by uuid,
  reopened_at timestamptz,
  reopen_reason text,
  unique(company_id, fiscal_year_id, period_no),
  check(ends_on >= starts_on)
);

-- 모듈별(매출/매입/재고/급여) 부분 마감 및 거래 잠금
create table app.module_closing_lock (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  module_type text not null check(module_type in ('SALES','PURCHASE','INVENTORY','PAYROLL','ACCOUNTING')),
  lock_year_month date not null,
  is_locked boolean not null default true,
  locked_at timestamptz not null default clock_timestamp(),
  locked_by uuid,
  unique(company_id, module_type, lock_year_month)
);

create table app.account (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  code text not null,
  name text not null,
  account_type text not null,
  normal_side text not null check(normal_side in ('DEBIT','CREDIT')),
  control_type text,
  valid_from date not null,
  valid_to date,
  status text not null default 'ACTIVE',
  unique(company_id, code, valid_from)
);

create table app.accounting_dimension (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  dimension_type text not null,
  code text not null,
  name text not null,
  valid_from date not null,
  valid_to date,
  unique(company_id, dimension_type, code, valid_from)
);

create table app.exchange_rate_snapshot (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  from_currency char(3) not null,
  to_currency char(3) not null,
  rate numeric(20,10) not null check(rate > 0),
  direction text not null,
  rate_date date not null,
  source text not null,
  approved_manual boolean not null default false,
  unique(company_id, from_currency, to_currency, rate_date, source)
);

-- outbox_event (세금계산서 전송 이력 및 외부 연동 공통 큐)
create table app.outbox_event (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  topic text not null,
  aggregate_type text not null,
  aggregate_id uuid not null,
  event_version integer not null default 1,
  payload_version integer not null default 1,
  payload jsonb not null,
  dedupe_key text not null,
  available_at timestamptz not null default clock_timestamp(),
  leased_until timestamptz,
  attempt_count integer not null default 0,
  status text not null default 'PENDING' check(status in ('PENDING','LEASED','RETRY','DELIVERED','DEAD')),
  last_error text,
  unique(company_id, topic, dedupe_key)
);

create table app.journal_entry (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  posting_date date not null,
  description text not null,
  status text not null default 'DRAFT' check(status in ('DRAFT','POSTED')),
  source_type text,
  source_id uuid,
  reversal_of_id uuid,
  idempotency_key text not null,
  posted_at timestamptz,
  posted_by uuid,
  unique nulls not distinct(company_id, tax_unit_id, document_no),
  unique(company_id, idempotency_key)
);

create table app.journal_line (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  journal_entry_id uuid not null,
  line_no integer not null,
  account_id uuid not null,
  dimension_id uuid,
  party_id uuid,
  base_debit_amount bigint not null default 0 check(base_debit_amount >= 0),
  base_credit_amount bigint not null default 0 check(base_credit_amount >= 0),
  transaction_currency char(3) not null default 'KRW',
  transaction_amount numeric(20,4),
  exchange_rate numeric(20,10),
  exchange_rate_source text,
  exchange_rate_date date,
  memo text,
  unique(company_id, journal_entry_id, line_no),
  check((base_debit_amount = 0) <> (base_credit_amount = 0))
);

create table app.open_item (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  party_id uuid not null,
  journal_line_id uuid not null,
  due_date date,
  original_amount_krw bigint not null,
  status text not null default 'OPEN' check(status in ('OPEN','PARTIALLY_SETTLED','SETTLED','VOID'))
);

create table app.open_item_allocation (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  debit_open_item_id uuid not null,
  credit_open_item_id uuid not null,
  amount_krw bigint not null check(amount_krw > 0),
  allocated_on date not null,
  reversal_of_id uuid,
  idempotency_key text not null,
  unique(company_id, idempotency_key),
  check(debit_open_item_id <> credit_open_item_id)
);

-- 세금계산서: 거래처 사업자번호·상호·대표자·법적 스냅샷 열 보강
create table app.tax_invoice (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  supplier_party_id uuid not null,
  customer_party_id uuid not null,
  counterparty_biz_reg_no text not null default '',
  counterparty_company_name text not null default '',
  counterparty_representative_name text not null default '',
  legal_snapshot jsonb not null default '{}'::jsonb,
  issue_date date not null,
  supply_amount_krw bigint not null,
  tax_amount_krw bigint not null,
  approval_no text,
  original_invoice_id uuid,
  modification_reason text,
  status text not null default 'DRAFT' check(status in ('DRAFT','ISSUED','QUEUED','TRANSMITTED','FAILED','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no),
  unique nulls not distinct(company_id, approval_no)
);

create table app.tax_invoice_line (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  tax_invoice_id uuid not null,
  line_no integer not null,
  description text not null,
  quantity numeric(20,6) not null,
  unit_price_krw bigint not null,
  supply_amount_krw bigint not null,
  tax_amount_krw bigint not null,
  tax_code_id uuid,
  unique(company_id, tax_invoice_id, line_no)
);

-- 전자세금계산서 전송 이력: outbox와 연결
create table app.tax_transmission_attempt (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  tax_invoice_id uuid not null,
  outbox_event_id uuid references app.outbox_event(id),
  attempt_no integer not null,
  provider text not null,
  idempotency_key text not null,
  requested_at timestamptz not null,
  completed_at timestamptz,
  result_code text,
  status text not null default 'QUEUED',
  unique(company_id, idempotency_key)
);

create table app.vat_return (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  period_start date not null,
  period_end date not null,
  input_snapshot_at timestamptz not null,
  status text not null default 'DRAFT' check(status in ('DRAFT','REVIEWED','FILED','AMENDED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

create table app.vat_return_line (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  vat_return_id uuid not null,
  tax_code_id uuid not null,
  source_type text not null,
  source_id uuid not null,
  supply_amount_krw bigint not null,
  tax_amount_krw bigint not null
);

create table app.bank_account (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  bank_code text not null,
  account_ciphertext bytea not null,
  account_hmac bytea not null,
  masked_account text not null,
  currency_code char(3) not null default 'KRW',
  status text not null default 'ACTIVE',
  unique(company_id, account_hmac)
);

create table app.bank_transaction (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  bank_account_id uuid not null,
  provider text not null,
  provider_transaction_id text not null,
  raw_payload jsonb not null,
  raw_hash bytea not null,
  occurred_at timestamptz not null,
  amount_krw bigint not null,
  status text not null default 'UNMATCHED' check(status in ('UNMATCHED','PARTIALLY_MATCHED','MATCHED','IGNORED')),
  unique(company_id, provider, provider_transaction_id)
);

create table app.bank_reconciliation (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  bank_transaction_id uuid not null,
  journal_line_id uuid not null,
  amount_krw bigint not null check(amount_krw > 0),
  matched_at timestamptz not null,
  reversed_at timestamptz
);

create table app.fixed_asset (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  asset_no text not null,
  name text not null,
  acquired_on date not null,
  acquisition_cost_krw bigint not null,
  useful_life_months integer not null check(useful_life_months > 0),
  residual_value_krw bigint not null default 0,
  status text not null default 'DRAFT' check(status in ('DRAFT','ACTIVE','DISPOSED')),
  unique nulls not distinct(company_id, tax_unit_id, asset_no)
);

create table app.depreciation_schedule (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  fixed_asset_id uuid not null,
  posting_date date not null,
  amount_krw bigint not null check(amount_krw >= 0),
  status text not null default 'PLANNED',
  journal_entry_id uuid,
  unique(company_id, fixed_asset_id, posting_date)
);

create table app.asset_event (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  fixed_asset_id uuid not null,
  event_type text not null,
  event_date date not null,
  amount_krw bigint,
  journal_entry_id uuid,
  details jsonb not null default '{}'::jsonb
);

create table app.budget (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  version_no text not null,
  fiscal_year_id uuid not null,
  control_mode text not null default 'WARN' check(control_mode in ('NONE','WARN','BLOCK')),
  status text not null default 'DRAFT' check(status in ('DRAFT','SUBMITTED','APPROVED','ACTIVE','CLOSED','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no),
  unique(company_id, fiscal_year_id, version_no)
);

create table app.budget_line (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  budget_id uuid not null,
  account_id uuid not null,
  dimension_id uuid,
  period_no integer not null,
  amount_krw bigint not null check(amount_krw >= 0),
  unique(company_id, budget_id, account_id, dimension_id, period_no)
);

create table app.budget_commitment (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  budget_line_id uuid not null,
  source_type text not null,
  source_id uuid not null,
  committed_amount_krw bigint not null,
  actual_amount_krw bigint not null default 0,
  status text not null default 'OPEN'
);

create table app.cash_flow_plan (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  version_no text not null,
  horizon_start date not null,
  horizon_end date not null,
  status text not null default 'DRAFT',
  unique(company_id, version_no)
);

create table app.cash_flow_item (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  cash_flow_plan_id uuid not null,
  flow_date date not null,
  direction text not null check(direction in ('IN','OUT')),
  certainty text not null check(certainty in ('ACTUAL','COMMITTED','FORECAST')),
  amount_krw bigint not null check(amount_krw >= 0),
  source_type text,
  source_id uuid
);

create table app.expense_claim (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  claimant_id uuid not null,
  expense_date date not null,
  status text not null default 'DRAFT' check(status in ('DRAFT','SUBMITTED','APPROVED','REJECTED','PAID','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

create table app.expense_line (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  expense_claim_id uuid not null,
  line_no integer not null,
  account_id uuid,
  amount_krw bigint not null check(amount_krw > 0),
  tax_amount_krw bigint not null default 0,
  receipt_file_id uuid,
  unique(company_id, expense_claim_id, line_no)
);

create table app.corporate_card (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  card_token text not null,
  masked_card_no text not null,
  holder_member_id uuid,
  status text not null default 'ACTIVE',
  unique(company_id, card_token)
);

create table app.card_transaction (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  corporate_card_id uuid not null,
  provider_transaction_id text not null,
  approved_at timestamptz not null,
  amount_krw bigint not null,
  merchant_name text,
  original_transaction_id uuid,
  status text not null default 'UNCLAIMED' check(status in ('UNCLAIMED','CLAIMED','POSTED','CANCELLED')),
  unique(company_id, provider_transaction_id)
);

create table app.card_claim (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  card_transaction_id uuid not null,
  expense_line_id uuid not null,
  claimed_amount_krw bigint not null check(claimed_amount_krw > 0),
  unique(company_id, card_transaction_id, expense_line_id)
);

-- ==============================================================================
-- 10. 무역 및 프로젝트
-- ==============================================================================
create table app.trade_document (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  trade_type text not null check(trade_type in ('IMPORT','EXPORT')),
  document_type text not null,
  file_object_id uuid,
  source_hash bytea,
  extracted_fields jsonb,
  status text not null default 'DRAFT' check(status in ('DRAFT','UPLOADED','EXTRACTED','CONFIRMED','VOID')),
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

create table app.letter_of_credit (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  lc_no text not null,
  party_id uuid not null,
  currency_code char(3) not null,
  amount numeric(20,4) not null,
  expires_on date,
  status text not null default 'OPEN',
  unique nulls not distinct(company_id, tax_unit_id, lc_no)
);

create table app.import_shipment (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  supplier_id uuid not null,
  incoterm text,
  vessel_or_flight text,
  shipped_on date,
  arrived_on date,
  status text not null default 'PLANNED' check(status in ('PLANNED','SHIPPED','CUSTOMS_CLEARED','RECEIVED','SETTLED','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

create table app.customs_declaration (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  import_shipment_id uuid not null,
  declaration_no text not null,
  declared_on date not null,
  hs_code text,
  customs_amount_krw bigint not null default 0,
  unique nulls not distinct(company_id, tax_unit_id, declaration_no)
);

create table app.landed_cost (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  import_shipment_id uuid not null,
  cost_type text not null,
  amount_krw bigint not null check(amount_krw >= 0),
  allocation_method text not null
);

create table app.landed_cost_allocation (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  landed_cost_id uuid not null,
  goods_receipt_line_id uuid not null,
  allocated_amount_krw bigint not null check(allocated_amount_krw >= 0)
);

create table app.project (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  project_code text not null,
  name text not null,
  party_id uuid,
  starts_on date not null,
  ends_on date,
  status text not null default 'PLANNED' check(status in ('PLANNED','ACTIVE','ON_HOLD','COMPLETED','CANCELLED')),
  unique(company_id, project_code),
  check(ends_on is null or ends_on >= starts_on)
);

create table app.project_member (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  project_id uuid not null,
  member_id uuid not null,
  valid_from date not null,
  valid_to date,
  unique(company_id, project_id, member_id, valid_from)
);

create table app.project_task (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  project_id uuid not null,
  parent_id uuid,
  title text not null,
  assignee_id uuid,
  due_date date,
  status text not null default 'TODO' check(status in ('TODO','IN_PROGRESS','DONE','CANCELLED'))
);

create table app.timesheet (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  member_id uuid not null,
  project_id uuid,
  project_task_id uuid,
  work_date date not null,
  minutes integer not null check(minutes > 0),
  status text not null default 'DRAFT' check(status in ('DRAFT','SUBMITTED','APPROVED','REJECTED'))
);

-- ==============================================================================
-- 11. 인사·급여·법정교육·퇴직 (열 보강 및 테이블 추가)
-- ==============================================================================
create table app.employee (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  member_id uuid,
  employee_no text not null,
  name text not null,
  resident_id_ciphertext bytea,
  resident_id_hmac bytea,
  resident_id_masked text,
  pii_key_version text,
  hired_on date not null,
  terminated_on date,
  status text not null default 'ONBOARDING' check(status in ('ONBOARDING','ACTIVE','LEAVE','TERMINATED')),
  unique(company_id, employee_no)
);

create table app.employment_contract (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  employee_id uuid not null,
  starts_on date not null,
  ends_on date,
  contract_type text not null,
  wage_terms_ciphertext bytea,
  status text not null default 'ACTIVE',
  check(ends_on is null or ends_on >= starts_on)
);

create table app.attendance_event (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  employee_id uuid not null,
  event_type text not null check(event_type in ('CLOCK_IN','CLOCK_OUT','BREAK_START','BREAK_END','CORRECTION')),
  occurred_at timestamptz not null,
  source text not null,
  correction_of_id uuid,
  idempotency_key text not null,
  unique(company_id, idempotency_key)
);

create table app.attendance_day (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  employee_id uuid not null,
  work_date date not null,
  scheduled_minutes integer not null default 0,
  worked_minutes integer not null default 0,
  overtime_minutes integer not null default 0,
  status text not null default 'OPEN',
  unique(company_id, employee_id, work_date)
);

-- 교대근무표/근무조 및 배정 테이블
create table app.shift_pattern (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  code text not null,
  name text not null,
  start_time time not null,
  end_time time not null,
  break_minutes integer not null default 60,
  color text,
  status text not null default 'ACTIVE',
  unique(company_id, code)
);

create table app.shift_assignment (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  employee_id uuid not null,
  shift_pattern_id uuid not null,
  work_date date not null,
  notes text,
  unique(company_id, employee_id, work_date)
);

create table app.leave_policy (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  code text not null,
  name text not null,
  accrual_rule jsonb not null,
  valid_from date not null,
  valid_to date,
  unique(company_id, code, valid_from)
);

create table app.leave_request (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  employee_id uuid not null,
  leave_policy_id uuid not null,
  starts_on date not null,
  ends_on date not null,
  units numeric(10,4) not null check(units > 0),
  status text not null default 'DRAFT' check(status in ('DRAFT','SUBMITTED','APPROVED','REJECTED','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no),
  check(ends_on >= starts_on)
);

create table app.leave_ledger (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  employee_id uuid not null,
  leave_policy_id uuid not null,
  event_date date not null,
  units numeric(10,4) not null,
  event_type text not null,
  source_type text not null,
  source_id uuid not null,
  reversal_of_id uuid,
  idempotency_key text not null,
  unique(company_id, idempotency_key)
);

create table app.evaluation_cycle (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  name text not null,
  starts_on date not null,
  ends_on date not null,
  status text not null default 'DRAFT',
  check(ends_on >= starts_on)
);

create table app.evaluation (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  cycle_id uuid not null,
  employee_id uuid not null,
  evaluator_id uuid not null,
  score numeric(10,4),
  result_snapshot jsonb,
  status text not null default 'DRAFT' check(status in ('DRAFT','IN_REVIEW','FINALIZED')),
  unique(company_id, cycle_id, employee_id, evaluator_id)
);

create table app.job_posting (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  posting_no text not null,
  title text not null,
  opened_on date not null,
  closes_on date,
  status text not null default 'DRAFT',
  privacy_notice_version text not null,
  unique nulls not distinct(company_id, tax_unit_id, posting_no)
);

create table app.candidate (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  name_ciphertext bytea not null,
  email_hmac bytea,
  contact_masked text,
  consented_at timestamptz not null,
  retention_until date,
  status text not null default 'ACTIVE'
);

create table app.application (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  job_posting_id uuid not null,
  candidate_id uuid not null,
  applied_at timestamptz not null,
  status text not null default 'APPLIED' check(status in ('APPLIED','SCREENING','INTERVIEW','OFFERED','HIRED','REJECTED','WITHDRAWN')),
  unique(company_id, job_posting_id, candidate_id)
);

-- 법정의무교육 과정, 신청 및 이력 테이블
create table app.statutory_education (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  code text not null,
  name text not null,
  category text not null,
  legal_frequency_months integer not null default 12,
  target_audience text not null default 'ALL',
  status text not null default 'ACTIVE',
  unique(company_id, code)
);

create table app.education_registration (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  education_id uuid not null,
  employee_id uuid not null,
  registered_at timestamptz not null default clock_timestamp(),
  status text not null default 'APPLIED' check(status in ('APPLIED','APPROVED','REJECTED','CANCELLED')),
  approved_by uuid,
  notes text,
  unique(company_id, education_id, employee_id, registered_at)
);

create table app.education_record (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  education_id uuid not null,
  employee_id uuid not null,
  registration_id uuid,
  completed_on date,
  expires_on date,
  institution text,
  certificate_file_id uuid,
  status text not null default 'COMPLETED' check(status in ('ENROLLED','COMPLETED','FAILED','EXPIRED')),
  unique nulls not distinct(company_id, education_id, employee_id, completed_on)
);

-- 사직/퇴직 및 퇴직금 정산 테이블
create table app.resignation (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  employee_id uuid not null,
  requested_on date not null,
  expected_last_day date not null,
  actual_last_day date,
  reason text,
  status text not null default 'REQUESTED' check(status in ('REQUESTED','APPROVED','REJECTED','COMPLETED','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

create table app.severance_pay (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  resignation_id uuid not null,
  employee_id uuid not null,
  calculation_base_json jsonb not null default '{}'::jsonb,
  service_days integer not null check(service_days > 0),
  average_wage_krw bigint not null check(average_wage_krw >= 0),
  severance_amount_krw bigint not null check(severance_amount_krw >= 0),
  tax_amount_krw bigint not null default 0,
  net_severance_krw bigint not null check(net_severance_krw >= 0),
  payment_date date,
  journal_entry_id uuid,
  status text not null default 'DRAFT' check(status in ('DRAFT','CALCULATED','APPROVED','PAID')),
  unique(company_id, resignation_id)
);

create table app.pay_component (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  code text not null,
  name text not null,
  component_type text not null check(component_type in ('EARNING','DEDUCTION')),
  taxable boolean not null,
  formula jsonb not null,
  valid_from date not null,
  valid_to date,
  unique(company_id, code, valid_from)
);

create table app.payroll_run (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  period_start date not null,
  period_end date not null,
  formula_version text not null,
  input_snapshot jsonb not null,
  status text not null default 'DRAFT' check(status in ('DRAFT','CALCULATED','REVIEWED','FINALIZED','PAID','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

-- 급여 결과: 귀속연월·지급일·과세합계·비과세합계·수령 계좌 스냅샷(암호문 bytea) 열 보강
create table app.payroll_result (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  payroll_run_id uuid not null,
  employee_id uuid not null,
  attribution_month date not null,
  payment_date date,
  taxable_total_krw bigint not null default 0 check(taxable_total_krw >= 0),
  non_taxable_total_krw bigint not null default 0 check(non_taxable_total_krw >= 0),
  encrypted_bank_account bytea,
  gross_amount_krw bigint not null,
  deduction_amount_krw bigint not null,
  net_amount_krw bigint not null,
  calculation_snapshot jsonb not null,
  unique(company_id, payroll_run_id, employee_id)
);

create table app.payroll_result_line (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  payroll_result_id uuid not null,
  pay_component_id uuid not null,
  amount_krw bigint not null,
  basis_snapshot jsonb not null
);

create table app.insurance_profile (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  employee_id uuid not null,
  insurance_type text not null,
  acquired_on date,
  lost_on date,
  monthly_compensation_krw bigint,
  status text not null default 'ACTIVE',
  unique(company_id, employee_id, insurance_type, acquired_on)
);

create table app.insurance_event (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  insurance_profile_id uuid not null,
  event_type text not null,
  event_date date not null,
  status text not null default 'PENDING' check(status in ('PENDING','REPORTED','ACCEPTED','REJECTED')),
  payload_snapshot jsonb not null
);

create table app.insurance_ledger (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  employee_id uuid not null,
  insurance_type text not null,
  period_month date not null,
  employee_amount_krw bigint not null,
  employer_amount_krw bigint not null,
  adjustment_amount_krw bigint not null default 0,
  source_id uuid not null,
  reversal_of_id uuid
);

create table app.withholding_filing (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  period_month date not null,
  input_snapshot jsonb not null,
  status text not null default 'DRAFT' check(status in ('DRAFT','VALIDATED','FILED','DISCARDED')),
  filed_at timestamptz,
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

create table app.year_end_settlement (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  tax_year integer not null,
  employee_id uuid not null,
  input_snapshot jsonb not null,
  result_snapshot jsonb,
  settlement_amount_krw bigint,
  status text not null default 'DRAFT',
  unique(company_id, tax_year, employee_id)
);

-- ==============================================================================
-- 12. 결재 및 그룹웨어·전자문서함·알림 (결재 해시 제거, 전자문서함·알림 테이블 추가)
-- ==============================================================================
create table app.approval_definition (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  code text not null,
  version_no integer not null,
  document_type text not null,
  condition_snapshot jsonb not null default '{}'::jsonb,
  status text not null default 'DRAFT',
  unique(company_id, code, version_no)
);

create table app.approval_definition_step (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  definition_id uuid not null,
  step_no integer not null,
  parallel_group text,
  completion_rule text not null default 'ALL' check(completion_rule in ('ALL','ANY','QUORUM')),
  quorum_count integer,
  approver_rule jsonb not null,
  allow_counter_approval boolean not null default false,
  unique(company_id, definition_id, step_no)
);

create table app.approval_instance (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  definition_id uuid not null,
  document_type text not null,
  document_id uuid not null,
  requester_id uuid not null,
  organization_snapshot jsonb not null,
  condition_snapshot jsonb not null,
  status text not null default 'DRAFT' check(status in ('DRAFT','IN_PROGRESS','APPROVED','REJECTED','WITHDRAWN')),
  unique(company_id, document_type, document_id)
);

create table app.approval_step_instance (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  approval_instance_id uuid not null,
  definition_step_id uuid not null,
  assignee_id uuid not null,
  delegated_from_id uuid,
  status text not null default 'WAITING' check(status in ('WAITING','ACTIVE','APPROVED','REJECTED','SKIPPED','DELEGATED')),
  activated_at timestamptz,
  completed_at timestamptz
);

-- 결재 행위: 블록체인식 해시 체인 제거, 추가 전용 감사 구조 적용
create table app.approval_action (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  approval_instance_id uuid not null,
  step_instance_id uuid,
  actor_id uuid not null,
  action text not null,
  channel text not null check(channel in ('WEB','MOBILE','API')),
  occurred_at timestamptz not null default clock_timestamp(),
  comment text
);

create table app.approval_delegation (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  delegator_id uuid not null,
  delegate_id uuid not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  resource_filter jsonb not null default '{}'::jsonb,
  status text not null default 'ACTIVE',
  check(ends_at > starts_at)
);

create table app.board (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  code text not null,
  name text not null,
  visibility text not null,
  status text not null default 'ACTIVE',
  unique(company_id, code)
);

create table app.board_post (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  board_id uuid not null,
  author_id uuid not null,
  title text not null,
  body text not null,
  status text not null default 'DRAFT' check(status in ('DRAFT','PUBLISHED','ARCHIVED','CANCELLED')),
  published_at timestamptz
);

create table app.calendar_event (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  organizer_id uuid not null,
  title text not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  recurrence_rule text,
  recurrence_exceptions jsonb not null default '[]'::jsonb,
  visibility text not null,
  status text not null default 'TENTATIVE' check(status in ('TENTATIVE','CONFIRMED','CANCELLED')),
  check(ends_at > starts_at)
);

create table app.calendar_participant (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  calendar_event_id uuid not null,
  member_id uuid not null,
  response text not null default 'NEEDS_ACTION',
  unique(company_id, calendar_event_id, member_id)
);

create table app.meeting (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  calendar_event_id uuid,
  title text not null,
  minutes text,
  status text not null default 'SCHEDULED'
);

create table app.message_thread (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  title text,
  visibility text not null default 'PRIVATE'
);

create table app.message (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  thread_id uuid not null,
  sender_id uuid not null,
  body text not null,
  sent_at timestamptz not null default clock_timestamp(),
  reply_to_id uuid
);

create table app.message_read (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  message_id uuid not null,
  member_id uuid not null,
  read_at timestamptz not null default clock_timestamp(),
  unique(company_id, message_id, member_id)
);

create table app.collaboration_task (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  title text not null,
  assignee_id uuid,
  due_date date,
  status text not null default 'TODO' check(status in ('TODO','IN_PROGRESS','DONE','CANCELLED'))
);

-- 전자문서함 (폴더·문서·버전)
create table app.doc_folder (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  parent_id uuid,
  folder_name text not null,
  folder_path text not null,
  status text not null default 'ACTIVE',
  unique(company_id, folder_path)
);

create table app.doc_document (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  folder_id uuid not null,
  document_no text not null,
  title text not null,
  current_version integer not null default 1,
  status text not null default 'ACTIVE' check(status in ('DRAFT','ACTIVE','ARCHIVED','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

create table app.doc_version (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_id uuid not null,
  version_no integer not null,
  file_object_id uuid not null,
  change_summary text,
  created_by_member_id uuid,
  unique(company_id, document_id, version_no)
);

-- 알림함 및 기기 토큰
create table app.notification_inbox (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  recipient_member_id uuid not null,
  title text not null,
  body text not null,
  action_url text,
  is_read boolean not null default false,
  read_at timestamptz,
  notification_type text not null default 'SYSTEM',
  priority text not null default 'NORMAL' check(priority in ('LOW','NORMAL','HIGH','URGENT')),
  occurred_at timestamptz not null default clock_timestamp()
);

create table app.device_token (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  member_id uuid not null,
  device_type text not null check(device_type in ('ANDROID','IOS','WEB')),
  token text not null,
  endpoint_arn text,
  last_seen_at timestamptz not null default clock_timestamp(),
  status text not null default 'ACTIVE' check(status in ('ACTIVE','REVOKED')),
  unique(company_id, token)
);

-- ==============================================================================
-- 13. 헬프데스크, 고객 A/S, 렌탈, EHS
-- ==============================================================================
create table app.helpdesk_ticket (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  ticket_no text not null,
  requester_id uuid not null,
  subject text not null,
  priority text not null,
  sla_due_at timestamptz,
  status text not null default 'OPEN' check(status in ('OPEN','ASSIGNED','IN_PROGRESS','RESOLVED','CLOSED','REOPENED','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, ticket_no)
);

create table app.helpdesk_comment (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  ticket_id uuid not null,
  author_id uuid not null,
  body text not null,
  is_internal boolean not null default false
);

create table app.helpdesk_assignment (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  ticket_id uuid not null,
  assignee_id uuid not null,
  assigned_at timestamptz not null,
  ended_at timestamptz
);

create table app.helpdesk_faq (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  question text not null,
  answer text not null,
  status text not null default 'DRAFT'
);

create table app.warranty_contract (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  party_id uuid not null,
  item_id uuid not null,
  serial_id uuid,
  starts_on date not null,
  ends_on date not null,
  terms_snapshot jsonb not null,
  status text not null default 'ACTIVE',
  check(ends_on >= starts_on)
);

create table app.service_ticket (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  ticket_no text not null,
  party_id uuid not null,
  item_id uuid,
  serial_id uuid,
  warranty_contract_id uuid,
  subject text not null,
  warranty_decision jsonb,
  status text not null default 'RECEIVED' check(status in ('RECEIVED','TRIAGED','ASSIGNED','IN_SERVICE','COMPLETED','CLOSED','CANCELLED')),
  unique nulls not distinct(company_id, tax_unit_id, ticket_no)
);

create table app.service_visit (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  service_ticket_id uuid not null,
  technician_id uuid,
  scheduled_at timestamptz,
  started_at timestamptz,
  ended_at timestamptz,
  result text
);

create table app.service_part_usage (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  service_ticket_id uuid not null,
  item_id uuid not null,
  quantity numeric(20,6) not null check(quantity > 0),
  stock_movement_id uuid not null,
  unique(company_id, stock_movement_id)
);

create table app.service_charge (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  service_ticket_id uuid not null,
  charge_type text not null,
  amount_krw bigint not null check(amount_krw >= 0),
  tax_amount_krw bigint not null default 0,
  journal_entry_id uuid
);

create table app.rental_asset (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  asset_no text not null,
  item_id uuid not null,
  serial_id uuid,
  status text not null default 'AVAILABLE',
  unique nulls not distinct(company_id, tax_unit_id, asset_no)
);

create table app.rental_contract (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  contract_no text not null,
  party_id uuid not null,
  rental_asset_id uuid not null,
  starts_on date not null,
  ends_on date,
  billing_cycle text not null,
  periodic_amount_krw bigint not null,
  status text not null default 'DRAFT' check(status in ('DRAFT','ACTIVE','SUSPENDED','TERMINATED','EXPIRED')),
  unique nulls not distinct(company_id, tax_unit_id, contract_no),
  check(ends_on is null or ends_on >= starts_on)
);

create table app.rental_billing_schedule (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  rental_contract_id uuid not null,
  billing_date date not null,
  amount_krw bigint not null,
  idempotency_key text not null,
  status text not null default 'SCHEDULED' check(status in ('SCHEDULED','GENERATED','PAID','VOID')),
  unique(company_id, idempotency_key),
  unique(company_id, rental_contract_id, billing_date)
);

create table app.rental_invoice_link (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  billing_schedule_id uuid not null,
  invoice_type text not null,
  invoice_id uuid not null,
  unique(company_id, billing_schedule_id, invoice_type)
);

create table app.rental_deposit (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  rental_contract_id uuid not null,
  event_type text not null check(event_type in ('RECEIPT','RETURN','FORFEIT')),
  amount_krw bigint not null check(amount_krw > 0),
  event_date date not null,
  journal_entry_id uuid not null
);

create table app.ehs_incident (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  incident_no text not null,
  equipment_id uuid,
  occurred_at timestamptz not null,
  severity text not null,
  description text not null,
  status text not null default 'REPORTED' check(status in ('REPORTED','INVESTIGATING','ACTION_REQUIRED','CLOSED')),
  unique nulls not distinct(company_id, tax_unit_id, incident_no)
);

create table app.ehs_risk (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  risk_no text not null,
  hazard text not null,
  likelihood integer not null,
  impact integer not null,
  status text not null default 'IDENTIFIED' check(status in ('IDENTIFIED','ASSESSED','MITIGATING','ACCEPTED','CLOSED')),
  unique nulls not distinct(company_id, tax_unit_id, risk_no)
);

create table app.ehs_inspection (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  inspection_no text not null,
  inspected_on date not null,
  equipment_id uuid,
  result jsonb not null,
  status text not null default 'OPEN',
  unique nulls not distinct(company_id, tax_unit_id, inspection_no)
);

create table app.ehs_review (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  source_type text not null,
  source_id uuid not null,
  reviewed_at timestamptz,
  conclusion text,
  status text not null default 'PENDING'
);

create table app.ehs_action (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  source_type text not null,
  source_id uuid not null,
  assignee_id uuid,
  due_date date,
  action text not null,
  status text not null default 'OPEN' check(status in ('OPEN','IN_PROGRESS','DONE','CANCELLED'))
);

-- ==============================================================================
-- 14. 구독·결제·쿠폰·토큰 (쿠폰, 토큰 보류·환불 테이블 추가)
-- ==============================================================================
create table app.billing_account (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  billing_email_ciphertext bytea,
  tax_invoice_auto_start_on date,
  status text not null default 'ACTIVE',
  unique(company_id)
);

create table app.plan_version (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  plan_code text not null,
  version_no integer not null,
  price_krw bigint not null check(price_krw >= 0),
  features jsonb not null,
  valid_from date not null,
  valid_to date,
  unique(company_id, plan_code, version_no)
);

create table app.subscription (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  billing_account_id uuid not null,
  plan_version_id uuid not null,
  starts_on date not null,
  ends_on date,
  status text not null default 'TRIAL' check(status in ('TRIAL','ACTIVE','PAST_DUE','SUSPENDED','CANCELLED','EXPIRED')),
  external_subscription_key text,
  unique(company_id, external_subscription_key)
);

create table app.entitlement (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  subscription_id uuid not null,
  feature_code text not null,
  limit_value numeric(20,4),
  valid_from timestamptz not null,
  valid_to timestamptz,
  unique(company_id, subscription_id, feature_code, valid_from)
);

create table app.seat_assignment (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  subscription_id uuid not null,
  member_id uuid not null,
  assigned_at timestamptz not null,
  released_at timestamptz,
  unique(company_id, subscription_id, member_id, assigned_at)
);

create table app.subscription_invoice (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  invoice_no text not null,
  subscription_id uuid not null,
  billing_period_start date not null,
  billing_period_end date not null,
  amount_krw bigint not null,
  tax_amount_krw bigint not null,
  status text not null default 'DRAFT',
  unique nulls not distinct(company_id, tax_unit_id, invoice_no)
);

create table app.payment (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  subscription_invoice_id uuid,
  provider text not null,
  provider_payment_id text not null,
  amount_krw bigint not null check(amount_krw > 0),
  paid_at timestamptz,
  status text not null default 'PENDING' check(status in ('PENDING','PAID','FAILED','PARTIALLY_REFUNDED','REFUNDED')),
  unique(company_id, provider, provider_payment_id)
);

create table app.refund (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  payment_id uuid not null,
  provider_refund_id text,
  amount_krw bigint not null check(amount_krw > 0),
  reason text not null,
  status text not null default 'PENDING',
  unique(company_id, provider_refund_id)
);

-- 쿠폰 및 사용 내역
create table app.coupon (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  code text not null,
  name text not null,
  discount_type text not null check(discount_type in ('FIXED_AMOUNT','PERCENTAGE')),
  discount_amount_krw bigint not null default 0 check(discount_amount_krw >= 0),
  discount_rate numeric(5,2) not null default 0 check(discount_rate between 0 and 100),
  valid_from timestamptz not null,
  valid_to timestamptz not null,
  max_uses integer check(max_uses is null or max_uses > 0),
  current_uses integer not null default 0 check(current_uses >= 0),
  status text not null default 'ACTIVE' check(status in ('ACTIVE','EXPIRED','DISABLED')),
  unique(company_id, code),
  check(valid_to >= valid_from)
);

create table app.coupon_redemption (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  coupon_id uuid not null,
  party_id uuid,
  subscription_invoice_id uuid not null,
  redeemed_at timestamptz not null default clock_timestamp(),
  discount_applied_krw bigint not null check(discount_applied_krw >= 0),
  unique(company_id, coupon_id, subscription_invoice_id)
);

-- AI 토큰 원장, 토큰 보류, 환불 요청
create table app.token_ledger (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  event_type text not null,
  amount bigint not null check(amount <> 0),
  source_type text not null,
  source_id uuid not null,
  reversal_of_id uuid,
  idempotency_key text not null,
  occurred_at timestamptz not null default clock_timestamp(),
  unique(company_id, idempotency_key)
);

create table app.token_hold (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  member_id uuid not null,
  purpose text not null,
  amount bigint not null check(amount > 0),
  status text not null default 'HELD' check(status in ('HELD','COMMITTED','RELEASED')),
  held_at timestamptz not null default clock_timestamp(),
  released_at timestamptz
);

create table app.token_refund_request (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  document_no text not null,
  requested_by uuid not null,
  amount bigint not null check(amount > 0),
  reason text not null,
  status text not null default 'REQUESTED' check(status in ('REQUESTED','APPROVED','REJECTED','PROCESSED')),
  reviewed_at timestamptz,
  reviewed_by uuid,
  unique nulls not distinct(company_id, tax_unit_id, document_no)
);

-- ==============================================================================
-- 15. AI 기록 (프롬프트 원문 저장 여부는 회사 설정)
-- ==============================================================================
create table app.ai_policy (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  version_no integer not null,
  opted_in boolean not null default false,
  save_prompt boolean not null default false,
  allowed_purposes text[] not null default '{}',
  allowed_models text[] not null default '{}',
  training_allowed boolean not null default false check(training_allowed = false),
  interaction_retention_days integer not null default 30 check(interaction_retention_days >= 0),
  valid_from timestamptz not null,
  valid_to timestamptz,
  unique(company_id, version_no)
);

create table app.ai_interaction (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  policy_id uuid not null,
  purpose text not null,
  model text not null,
  prompt_ciphertext bytea,
  response_ciphertext bytea,
  redaction_summary jsonb not null,
  status text not null default 'RECEIVED' check(status in ('RECEIVED','REDACTED','SENT','COMPLETED','FAILED')),
  occurred_at timestamptz not null default clock_timestamp()
);

create table app.ai_feedback (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  interaction_id uuid not null,
  member_id uuid not null,
  rating smallint check(rating between 1 and 5),
  comment text
);

create table app.ai_usage_ledger (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  interaction_id uuid,
  model text not null,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  cost_krw bigint not null default 0,
  occurred_at timestamptz not null,
  idempotency_key text not null,
  unique(company_id, idempotency_key)
);

-- ==============================================================================
-- 16. 포털 및 EDI
-- ==============================================================================
create table app.portal_principal (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  party_id uuid not null,
  auth_user_id uuid,
  email_hmac bytea,
  status text not null default 'ACTIVE',
  unique(company_id, auth_user_id)
);

create table app.portal_invite (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  party_id uuid not null,
  token_hash bytea not null,
  expires_at timestamptz not null,
  status text not null default 'PENDING' check(status in ('PENDING','ACCEPTED','EXPIRED','REVOKED')),
  unique(company_id, token_hash)
);

create table app.portal_document_access (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  portal_principal_id uuid not null,
  document_type text not null,
  document_id uuid not null,
  published_at timestamptz not null,
  expires_at timestamptz,
  unique(company_id, portal_principal_id, document_type, document_id)
);

create table app.edi_partner (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  party_id uuid not null,
  partner_code text not null,
  schema_version text not null,
  status text not null default 'ACTIVE',
  unique(company_id, partner_code)
);

create table app.edi_item_map (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  edi_partner_id uuid not null,
  partner_item_code text not null,
  item_id uuid not null,
  valid_from date not null,
  valid_to date,
  unique(company_id, edi_partner_id, partner_item_code, valid_from)
);

create table app.edi_document (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  edi_partner_id uuid not null,
  direction text not null check(direction in ('IN','OUT')),
  message_type text not null,
  partner_message_id text not null,
  schema_version text not null,
  raw_file_id uuid,
  status text not null check(status in ('RECEIVED','QUEUED','VALIDATED','PROCESSED','ACKED','FAILED')),
  attempt_count integer not null default 0,
  unique(company_id, edi_partner_id, partner_message_id)
);

create table app.edi_acknowledgement (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  edi_document_id uuid not null,
  ack_code text not null,
  received_at timestamptz not null,
  payload jsonb not null,
  unique(company_id, edi_document_id, ack_code)
);

-- ==============================================================================
-- 17. 파일, 범용 가져오기 및 OCR 추출 이력
-- ==============================================================================
create table app.file_object (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  bucket text not null,
  object_key text not null,
  original_name text not null,
  mime_type text not null,
  size_bytes bigint not null check(size_bytes >= 0),
  sha256 bytea,
  status text not null default 'PENDING_UPLOAD' check(status in ('PENDING_UPLOAD','AVAILABLE','QUARANTINED','RETENTION_LOCKED','PURGE_PENDING','PURGED')),
  retention_until date,
  unique(company_id, bucket, object_key)
);

create table app.file_upload_session (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  file_object_id uuid not null,
  upload_token_hash bytea not null,
  expires_at timestamptz not null,
  completed_at timestamptz,
  expected_size_bytes bigint not null,
  expected_sha256 bytea,
  unique(company_id, upload_token_hash)
);

create table app.file_link (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  file_object_id uuid not null,
  owner_type text not null,
  owner_id uuid not null,
  purpose text not null,
  unique(company_id, file_object_id, owner_type, owner_id, purpose)
);

create table app.file_gc_job (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  file_object_id uuid not null,
  not_before timestamptz not null,
  attempt_count integer not null default 0,
  status text not null default 'PENDING' check(status in ('PENDING','RUNNING','SUCCEEDED','FAILED','BLOCKED')),
  last_error text
);

create table app.import_preset (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  product_code text not null,
  target_type text not null,
  version_no integer not null,
  mapping_template jsonb not null,
  validation_rules jsonb not null,
  unique(company_id, product_code, target_type, version_no)
);

create table app.import_job (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  source_system text not null,
  target_type text not null,
  file_object_id uuid not null,
  preset_id uuid,
  idempotency_key text not null,
  status text not null default 'UPLOADED' check(status in ('UPLOADED','MAPPED','VALIDATING','PREVIEW_READY','IMPORTING','PARTIAL','COMPLETED','FAILED','ROLLED_BACK')),
  total_rows bigint not null default 0,
  valid_rows bigint not null default 0,
  failed_rows bigint not null default 0,
  unique(company_id, idempotency_key)
);

create table app.import_mapping (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  import_job_id uuid not null,
  source_column text not null,
  target_field text not null,
  transform jsonb not null default '{}'::jsonb,
  unique(company_id, import_job_id, source_column)
);

create table app.import_row (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  import_job_id uuid not null,
  row_no bigint not null,
  source_key text,
  raw_data jsonb not null,
  normalized_data jsonb,
  validation_errors jsonb not null default '[]'::jsonb,
  target_id uuid,
  status text not null default 'PENDING' check(status in ('PENDING','VALID','IMPORTED','FAILED','ROLLED_BACK')),
  unique(company_id, import_job_id, row_no),
  unique nulls not distinct(company_id, import_job_id, source_key)
);

create table app.import_reconciliation (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  import_job_id uuid not null,
  metric text not null,
  source_value numeric(30,6) not null,
  imported_value numeric(30,6) not null,
  difference numeric(30,6) generated always as (imported_value - source_value) stored,
  unique(company_id, import_job_id, metric)
);

create table app.import_rollback (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  import_job_id uuid not null,
  requested_at timestamptz not null,
  completed_at timestamptz,
  status text not null default 'REQUESTED' check(status in ('REQUESTED','RUNNING','COMPLETED','FAILED')),
  result jsonb
);

-- OCR 추출 이력 테이블
create table app.ocr_extraction_log (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  source_type text not null check(source_type in ('BUSINESS_CARD','RECEIPT','TAX_INVOICE','TRADE_DOC')),
  file_object_id uuid,
  provider text not null,
  raw_text text not null,
  parsed_fields jsonb not null default '{}'::jsonb,
  confidence_score numeric(5,2),
  status text not null default 'SUCCESS' check(status in ('SUCCESS','PARTIAL','FAILED'))
);

-- ==============================================================================
-- 18. 외부 연동, 예약 작업 및 실시간 신호
-- ==============================================================================
create table app.integration_endpoint (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  provider text not null,
  endpoint_type text not null,
  secret_ref text,
  status text not null default 'ACTIVE',
  unique(company_id, provider, endpoint_type)
);

create table app.integration_delivery (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  outbox_event_id uuid not null,
  endpoint_id uuid not null,
  attempt_no integer not null,
  requested_at timestamptz not null,
  completed_at timestamptz,
  response_code integer,
  response_hash bytea,
  status text not null,
  unique(company_id, outbox_event_id, endpoint_id, attempt_no)
);

create table app.scheduled_job (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  job_name text not null,
  schedule_expression text not null,
  payload jsonb not null default '{}'::jsonb,
  next_run_at timestamptz,
  status text not null default 'ACTIVE',
  unique(company_id, job_name)
);

create table app.job_run (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  scheduled_job_id uuid not null,
  idempotency_key text not null,
  started_at timestamptz,
  finished_at timestamptz,
  status text not null default 'SCHEDULED' check(status in ('SCHEDULED','RUNNING','SUCCEEDED','FAILED')),
  result jsonb,
  unique(company_id, idempotency_key)
);

create table app.realtime_signal (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  resource_type text not null,
  resource_id uuid not null,
  change_kind text not null,
  event_version integer not null,
  channel_version integer not null default 1,
  available_at timestamptz not null default clock_timestamp(),
  published_at timestamptz,
  attempt_count integer not null default 0,
  status text not null default 'PENDING' check(status in ('PENDING','PUBLISHED','FAILED')),
  check(jsonb_build_object('resource_type',resource_type,'resource_id',resource_id,'change_kind',change_kind) is not null)
);

-- ==============================================================================
-- 19. 대리접속 (유지)
-- ==============================================================================
create table app.impersonation_approval (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  requested_by uuid not null,
  target_member_id uuid not null,
  approval_code_hash bytea not null,
  expires_at timestamptz not null,
  approved_at timestamptz,
  revoked_at timestamptz,
  status text not null default 'PENDING' check(status in ('PENDING','APPROVED','EXPIRED','REVOKED')),
  unique(company_id, approval_code_hash)
);

create table app.impersonation_session (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  approval_id uuid not null,
  actor_id uuid not null,
  target_member_id uuid not null,
  mfa_verified_at timestamptz,
  starts_at timestamptz,
  expires_at timestamptz not null,
  ended_at timestamptz,
  allowed_resources text[] not null default '{}',
  read_only boolean not null default true check(read_only = true),
  banner_text text not null,
  status text not null default 'PENDING_MFA' check(status in ('PENDING_MFA','ACTIVE','ENDED','EXPIRED','REVOKED'))
);

create table app.impersonation_action (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  session_id uuid not null,
  actor_id uuid not null,
  target_member_id uuid not null,
  resource_type text not null,
  resource_id uuid,
  action text not null check(action = 'READ'),
  occurred_at timestamptz not null default clock_timestamp(),
  request_id text not null,
  unique(company_id, session_id, request_id)
);

-- ==============================================================================
-- 20. 감사·보존·파기 (해시 체인 제거, 4단계 파기 워크플로)
-- ==============================================================================
create table app.audit_event (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  actor_id uuid,
  impersonator_id uuid,
  action text not null,
  resource_type text not null,
  resource_id uuid,
  before_hash bytea,
  after_hash bytea,
  diff_summary jsonb,
  request_id text not null,
  trace_id text,
  ip_hash bytea,
  occurred_at timestamptz not null default clock_timestamp()
);

create table app.access_log (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  actor_id uuid,
  impersonator_id uuid,
  session_id text,
  access_type text not null,
  resource_type text not null,
  resource_id uuid,
  request_id text not null,
  ip_hash bytea,
  occurred_at timestamptz not null default clock_timestamp()
);

create table app.retention_policy (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  data_class text not null,
  retention_months integer,
  trigger_event text not null,
  legal_basis text not null,
  requires_expert_confirmation boolean not null default false,
  valid_from date not null,
  valid_to date,
  unique(company_id, data_class, valid_from)
);

create table app.legal_hold (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  hold_no text not null,
  resource_type text not null,
  resource_id uuid,
  data_class text,
  reason text not null,
  starts_at timestamptz not null,
  released_at timestamptz,
  status text not null default 'ACTIVE' check(status in ('ACTIVE','RELEASED')),
  unique nulls not distinct(company_id, tax_unit_id, hold_no)
);

create table app.data_export_job (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  requested_by uuid not null,
  scope jsonb not null,
  requested_at timestamptz not null,
  ready_at timestamptz,
  expires_at timestamptz,
  downloaded_at timestamptz,
  file_object_id uuid,
  status text not null default 'REQUESTED' check(status in ('REQUESTED','RUNNING','READY','DOWNLOADED','EXPIRED','FAILED'))
);

-- 파기 워크플로: REQUESTED(요청) → APPROVED(승인) → EXECUTING(실행) → COMPLETED(기록) 4단계
create table app.destruction_job (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  job_no text not null,
  cutoff_at timestamptz not null,
  approved_by uuid,
  started_at timestamptz,
  completed_at timestamptz,
  status text not null default 'REQUESTED' check(status in ('REQUESTED','APPROVED','EXECUTING','COMPLETED','BLOCKED','FAILED')),
  unique nulls not distinct(company_id, tax_unit_id, job_no)
);

create table app.destruction_item (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  destruction_job_id uuid not null,
  resource_type text not null,
  resource_id uuid not null,
  data_class text not null,
  retention_until date,
  legal_hold_id uuid,
  status text not null default 'PENDING' check(status in ('PENDING','BLOCKED','DESTROYED','FAILED')),
  unique(company_id, destruction_job_id, resource_type, resource_id)
);

create table app.destruction_certificate (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  destruction_job_id uuid not null,
  certificate_no text not null,
  summary jsonb not null,
  issued_at timestamptz not null default clock_timestamp(),
  file_object_id uuid,
  unique nulls not distinct(company_id, tax_unit_id, certificate_no),
  unique(company_id, destruction_job_id)
);

-- 백업 실행 및 복구 훈련 테이블
create table app.backup_run (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  backup_type text not null check(backup_type in ('DAILY_SNAPSHOT','MANUAL','EXPORT')),
  started_at timestamptz not null default clock_timestamp(),
  completed_at timestamptz,
  status text not null default 'IN_PROGRESS' check(status in ('IN_PROGRESS','SUCCESS','FAILED')),
  object_key text,
  size_bytes bigint,
  checksum text,
  meta jsonb not null default '{}'::jsonb
);

create table app.restore_drill (
  like app._record_template including all,
  id uuid primary key default app.uuidv7(),
  backup_run_id uuid not null,
  drilled_at timestamptz not null default clock_timestamp(),
  drilled_by uuid,
  target_environment text not null,
  status text not null default 'IN_PROGRESS' check(status in ('IN_PROGRESS','SUCCESS','FAILED')),
  restored_row_count bigint,
  elapsed_seconds integer,
  verification_report jsonb not null default '{}'::jsonb
);

-- ==============================================================================
-- 21. 컨텍스트 함수 및 접근 권한 함수 (SECURITY DEFINER 2차 방어선)
-- ==============================================================================
create or replace function app.current_company_id() returns uuid
language plpgsql stable security definer set search_path = app, pg_temp as $$
declare
  v_cid_text text;
  v_rid_text text;
  v_verified text;
  v_cid uuid;
  v_rid uuid;
begin
  v_verified := current_setting('app.ctx_verified', true);
  if v_verified is distinct from 'true' then
    return null;
  end if;

  v_cid_text := current_setting('app.company_id', true);
  v_rid_text := current_setting('app.request_id', true);
  if v_cid_text is null or v_cid_text = '' or v_rid_text is null or v_rid_text = '' then
    return null;
  end if;

  v_cid := v_cid_text::uuid;
  v_rid := v_rid_text::uuid;

  -- begin_request 가 기록한 요청 행 id 및 회사 일치 여부 확인 (위조 시 0건 반환)
  if exists (select 1 from app.request_context rc where rc.id = v_rid and rc.company_id = v_cid) then
    return v_cid;
  end if;

  return null;
exception when others then
  return null;
end; $$;

create or replace function app.current_actor_id() returns uuid
language plpgsql stable security definer set search_path = app, pg_temp as $$
begin
  if current_setting('app.ctx_verified', true) is distinct from 'true' then
    return null;
  end if;
  return nullif(current_setting('app.actor_id', true), '')::uuid;
exception when others then return null;
end; $$;

create or replace function app.current_request_id() returns uuid
language plpgsql stable security definer set search_path = app, pg_temp as $$
begin
  if current_setting('app.ctx_verified', true) is distinct from 'true' then
    return null;
  end if;
  return nullif(current_setting('app.request_id', true), '')::uuid;
exception when others then return null;
end; $$;

create or replace function app.current_allowed_branch_ids() returns uuid[]
language plpgsql stable security definer set search_path = app, pg_temp as $$
begin
  if current_setting('app.ctx_verified', true) is distinct from 'true' then
    return '{}'::uuid[];
  end if;
  return coalesce(nullif(current_setting('app.allowed_branch_ids', true), '')::uuid[], '{}'::uuid[]);
exception when others then return '{}'::uuid[];
end; $$;

create or replace function app.current_company_wide() returns boolean
language plpgsql stable security definer set search_path = app, pg_temp as $$
begin
  if current_setting('app.ctx_verified', true) is distinct from 'true' then
    return false;
  end if;
  return coalesce(nullif(current_setting('app.company_wide', true), '')::boolean, false);
exception when others then return false;
end; $$;

create or replace function app.begin_request(
  p_user_id uuid,
  p_company_id uuid,
  p_branch_id uuid default null
) returns uuid
language plpgsql security definer set search_path = app, pg_temp as $$
declare
  v_member_id uuid;
  v_req_id uuid;
begin
  -- 사용자-회사 소속(멤버십 테이블, 활성 상태) 확인
  select m.id into v_member_id
  from app.member m
  join app.membership ms on ms.member_id = m.id and ms.company_id = p_company_id
  where m.company_id = p_company_id
    and (m.id = p_user_id or m.auth_user_id = p_user_id)
    and m.status = 'ACTIVE'
    and ms.status = 'ACTIVE'
    and ms.valid_from <= current_date
    and (ms.valid_to is null or ms.valid_to >= current_date)
  limit 1;

  if v_member_id is null then
    raise exception '활성 사용자-회사 소속(멤버십)이 존재하지 않습니다: user %, company %', p_user_id, p_company_id;
  end if;

  -- 지점이 제공된 경우 유효성 검증
  if p_branch_id is not null then
    if not exists (select 1 from app.branch where id = p_branch_id and company_id = p_company_id and status = 'ACTIVE') then
      raise exception '유효하지 않거나 비활성 지점입니다: branch %, company %', p_branch_id, p_company_id;
    end if;
  end if;

  -- 요청 행 기록 (서명 대신 begin_request 가 기록한 요청 행 id)
  v_req_id := app.uuidv7();
  insert into app.request_context (id, company_id, user_id, branch_id)
  values (v_req_id, p_company_id, v_member_id, p_branch_id);

  -- 트랜잭션 로컬 설정 (is_local = true)
  perform set_config('app.company_id', p_company_id::text, true);
  perform set_config('app.actor_id', v_member_id::text, true);
  perform set_config('app.request_id', v_req_id::text, true);
  perform set_config('app.ctx_verified', 'true', true);

  if p_branch_id is not null then
    perform set_config('app.allowed_branch_ids', ('{' || p_branch_id::text || '}'), true);
    perform set_config('app.branch_id', p_branch_id::text, true);
    perform set_config('app.company_wide', 'false', true);
  else
    perform set_config('app.company_wide', 'true', true);
  end if;

  return v_req_id;
end; $$;

create or replace function app.begin_impersonation(p_session_id uuid) returns uuid
language plpgsql security definer set search_path = app, pg_temp as $$
declare
  v_sess record;
  v_req_id uuid;
begin
  select s.* into v_sess
  from app.impersonation_session s
  where s.id = p_session_id
    and s.status = 'ACTIVE'
    and s.expires_at > clock_timestamp();

  if v_sess is null then
    raise exception '유효하지 않거나 만료된 대리접속 세션입니다: %', p_session_id;
  end if;

  v_req_id := app.uuidv7();
  insert into app.request_context (id, company_id, user_id, impersonator_id, impersonation_session_id)
  values (v_req_id, v_sess.company_id, v_sess.target_user_id, v_sess.admin_user_id, p_session_id);

  perform set_config('app.company_id', v_sess.company_id::text, true);
  perform set_config('app.actor_id', v_sess.target_user_id::text, true);
  perform set_config('app.impersonator_id', v_sess.admin_user_id::text, true);
  perform set_config('app.impersonation_session_id', p_session_id::text, true);
  perform set_config('app.request_id', v_req_id::text, true);
  perform set_config('app.ctx_verified', 'true', true);
  perform set_config('app.company_wide', 'true', true);

  return v_req_id;
end; $$;

-- 권한·멤버십·설정 관리 함수 (앱 롤은 직접 쓰기 불가, 관리 함수로만 쓰기 허용)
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
begin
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
begin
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
begin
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

create or replace function app.can(actor uuid, action_name text, resource jsonb)
returns boolean language sql stable security definer set search_path = app, pg_temp as $$
  select actor is not null
     and actor = app.current_actor_id()
     and exists (
       select 1 from app.permission_grant g
       where g.company_id = app.current_company_id() and g.member_id = actor
         and g.action = action_name and g.resource_type = coalesce(resource->>'type', '')
         and g.valid_from <= clock_timestamp() and (g.valid_to is null or g.valid_to > clock_timestamp())
         and g.cancelled_at is null
         and (g.scope_type = 'COMPANY'
           or (g.scope_type = 'BRANCH' and g.scope_id = (resource->>'branch_id')::uuid)
           or (g.scope_type = 'ORG' and g.scope_id = (resource->>'org_unit_id')::uuid)
           or (g.scope_type = 'SELF' and actor = (resource->>'owner_id')::uuid))
     );
$$;

create or replace function app.enforce_scope_company() returns trigger language plpgsql as $$
declare
  v_row jsonb := to_jsonb(new);
  v_branch_id uuid;
  v_tax_unit_id uuid;
begin
  if v_row ? 'branch_id' and v_row->>'branch_id' is not null then
    v_branch_id := (v_row->>'branch_id')::uuid;
    if not exists(select 1 from app.branch b where b.id = v_branch_id and b.company_id = new.company_id and b.status = 'ACTIVE') then
      raise exception '회사와 지점 범위가 일치하지 않습니다';
    end if;
  end if;
  if v_row ? 'tax_unit_id' and v_row->>'tax_unit_id' is not null then
    v_tax_unit_id := (v_row->>'tax_unit_id')::uuid;
    if not exists(select 1 from app.tax_unit t where t.id = v_tax_unit_id and t.company_id = new.company_id and t.status = 'ACTIVE') then
      raise exception '회사와 사업장 범위가 일치하지 않습니다';
    end if;
  end if;
  return new;
end; $$;

create or replace function app.touch_audit_columns() returns trigger language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  new.row_version := old.row_version + 1;
  return new;
end; $$;

-- 공통 감사 트리거 함수: 업무 쓰기 시 같은 트랜잭션에서 감사 행 작성 (실패 시 업무 쓰기도 롤백)
create or replace function app.record_audit_event() returns trigger
language plpgsql security definer set search_path = app, pg_temp as $$
declare
  v_req_id uuid;
  v_actor_id uuid;
  v_impersonator_id uuid;
  v_cid uuid;
  v_res_id uuid;
  v_before jsonb := null;
  v_after jsonb := null;
  v_summary jsonb;
begin
  v_req_id := app.current_request_id();
  v_actor_id := app.current_actor_id();
  v_impersonator_id := nullif(current_setting('app.impersonator_id', true), '')::uuid;

  if tg_op = 'INSERT' then
    v_cid := new.company_id;
    v_res_id := new.id;
    v_after := to_jsonb(new);
  elsif tg_op = 'UPDATE' then
    v_cid := new.company_id;
    v_res_id := new.id;
    v_before := to_jsonb(old);
    v_after := to_jsonb(new);
  elsif tg_op = 'DELETE' then
    v_cid := old.company_id;
    v_res_id := old.id;
    v_before := to_jsonb(old);
  end if;

  if v_req_id is null then
    v_req_id := app.uuidv7();
  end if;

  v_summary := jsonb_build_object(
    'table', tg_table_name,
    'op', tg_op,
    'before', v_before,
    'after', v_after
  );

  insert into app.audit_event (
    company_id,
    actor_id,
    impersonator_id,
    action,
    resource_type,
    resource_id,
    request_id,
    occurred_at,
    diff_summary
  ) values (
    v_cid,
    v_actor_id,
    v_impersonator_id,
    tg_op,
    tg_table_name,
    v_res_id,
    v_req_id::text,
    clock_timestamp(),
    v_summary
  );

  return coalesce(new, old);
end; $$;

-- ==============================================================================
-- 22. 재고 잔액 및 FOR UPDATE 직렬화 잠금 트리거 (동시 출고 경쟁 원천 차단)
-- ==============================================================================
create or replace function app.process_stock_movement_balance() returns trigger language plpgsql as $$
declare
  v_allow_negative boolean := false;
  v_from_bal record;
  v_to_bal record;
  v_available numeric(20,6);
begin
  if (tg_op = 'INSERT' and new.status = 'POSTED')
     or (tg_op = 'UPDATE' and old.status is distinct from 'POSTED' and new.status = 'POSTED') then

    -- 1. 출고 위치 처리: 행 잠금 및 가용량 검증
    if new.from_location_id is not null then
      insert into app.stock_balance (company_id, tax_unit_id, item_id, location_id, lot_id, serial_id, on_hand, reserved, hold)
      values (new.company_id, new.tax_unit_id, new.item_id, new.from_location_id, null, null, 0, 0, 0)
      on conflict (company_id, item_id, location_id, lot_id, serial_id) do nothing;

      select * into v_from_bal
      from app.stock_balance
      where company_id = new.company_id
        and item_id = new.item_id
        and location_id = new.from_location_id
        and lot_id is null
        and serial_id is null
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
          raise exception '음수 재고는 허용되지 않습니다: 품목 %, 위치 %, 현재고 %, 출고요청 % (가용량 부족: 잔여 가용량 %)',
            new.item_id, new.from_location_id, v_from_bal.on_hand, new.quantity, (v_from_bal.on_hand - v_from_bal.reserved - v_from_bal.hold);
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
      values (new.company_id, new.tax_unit_id, new.item_id, new.to_location_id, null, null, 0, 0, 0)
      on conflict (company_id, item_id, location_id, lot_id, serial_id) do nothing;

      select * into v_to_bal
      from app.stock_balance
      where company_id = new.company_id
        and item_id = new.item_id
        and location_id = new.to_location_id
        and lot_id is null
        and serial_id is null
      for update;

      update app.stock_balance
      set on_hand = on_hand + new.quantity,
          updated_at = clock_timestamp()
      where id = v_to_bal.id;
    end if;

  end if;

  return new;
end; $$;

create trigger check_stock_before_movement
  before insert or update on app.stock_movement
  for each row execute function app.process_stock_movement_balance();

-- ==============================================================================
-- 23. 후처리 일괄 설정: 복합 인덱스, 회사 FK, 범위 트리거, row_version, 공통 감사, RLS
-- ==============================================================================
do $$
declare
  r record;
  has_branch boolean;
  has_tax boolean;
  predicate text;
begin
  for r in
    select c.oid, c.relname
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'app' and c.relkind = 'r' and c.relname <> '_record_template'
      and exists(select 1 from pg_attribute a where a.attrelid = c.oid and a.attname = 'company_id' and not a.attisdropped)
  loop
    execute format('create unique index if not exists %I on app.%I(company_id, id)', 'uq_scope_' || r.oid, r.relname);
    if r.relname <> 'company' then
      execute format('alter table app.%I add constraint %I foreign key(company_id) references app.company(id)', r.relname, 'fk_company_' || r.oid);
    end if;

    select exists(select 1 from pg_attribute where attrelid = r.oid and attname = 'branch_id' and not attisdropped) into has_branch;
    select exists(select 1 from pg_attribute where attrelid = r.oid and attname = 'tax_unit_id' and not attisdropped) into has_tax;

    if has_branch or has_tax then
      execute format('create trigger enforce_scope before insert or update on app.%I for each row execute function app.enforce_scope_company()', r.relname);
    end if;

    if exists(select 1 from pg_attribute where attrelid = r.oid and attname = 'row_version' and not attisdropped) then
      execute format('create trigger touch_audit before update on app.%I for each row execute function app.touch_audit_columns()', r.relname);
    end if;

    -- 공통 감사 트리거 부착 (로그/인프라 테이블 제외한 업무 테이블 전체)
    if r.relname not in ('audit_event', 'access_log', 'impersonation_action', 'request_context', 'ocr_extraction_log') then
      execute format('create trigger audit_mutation after insert or update or delete on app.%I for each row execute function app.record_audit_event()', r.relname);
    end if;

    -- RLS 적용: 모든 업무 테이블에 FORCE ROW LEVEL SECURITY 유지
    predicate := 'company_id = app.current_company_id()';
    if has_branch then
      predicate := predicate || ' and (branch_id is null or app.current_company_wide() or branch_id = any(app.current_allowed_branch_ids()))';
    end if;
    execute format('alter table app.%I enable row level security', r.relname);
    execute format('alter table app.%I force row level security', r.relname);
    execute format('create policy company_branch_scope on app.%I using (%s) with check (%s)', r.relname, predicate, predicate);
  end loop;
end $$;

-- 회사 자체의 RLS 설정
alter table app.company enable row level security;
alter table app.company force row level security;
create policy company_self on app.company using(id = app.current_company_id()) with check(id = app.current_company_id());

-- ==============================================================================
-- 24. 핵심 관계 외래키 (교차회사 참조 차단)
-- ==============================================================================
alter table app.journal_line add constraint fk_journal_line_entry foreign key(company_id, journal_entry_id) references app.journal_entry(company_id, id);
alter table app.stock_movement_allocation add constraint fk_stock_alloc_move foreign key(company_id, stock_movement_id) references app.stock_movement(company_id, id);
alter table app.sales_order_line add constraint fk_sales_order_line_order foreign key(company_id, sales_order_id) references app.sales_order(company_id, id);
alter table app.purchase_order_line add constraint fk_purchase_order_line_order foreign key(company_id, purchase_order_id) references app.purchase_order(company_id, id);
alter table app.goods_receipt_line add constraint fk_receipt_line_receipt foreign key(company_id, goods_receipt_id) references app.goods_receipt(company_id, id);
alter table app.payroll_result add constraint fk_payroll_result_run foreign key(company_id, payroll_run_id) references app.payroll_run(company_id, id);
alter table app.approval_step_instance add constraint fk_approval_step_instance foreign key(company_id, approval_instance_id) references app.approval_instance(company_id, id);
alter table app.import_row add constraint fk_import_row_job foreign key(company_id, import_job_id) references app.import_job(company_id, id);
alter table app.destruction_item add constraint fk_destruction_item_job foreign key(company_id, destruction_job_id) references app.destruction_job(company_id, id);
alter table app.doc_version add constraint fk_doc_version_doc foreign key(company_id, document_id) references app.doc_document(company_id, id);
alter table app.branch_transfer add constraint fk_branch_transfer_from foreign key(company_id, from_branch_id) references app.branch(company_id, id);
alter table app.branch_transfer add constraint fk_branch_transfer_to foreign key(company_id, to_branch_id) references app.branch(company_id, id);
alter table app.shift_assignment add constraint fk_shift_assign_pattern foreign key(company_id, shift_pattern_id) references app.shift_pattern(company_id, id);
alter table app.education_registration add constraint fk_edu_reg_course foreign key(company_id, education_id) references app.statutory_education(company_id, id);
alter table app.restore_drill add constraint fk_restore_drill_run foreign key(company_id, backup_run_id) references app.backup_run(company_id, id);

-- ==============================================================================
-- 25. 모듈 마감 공통 가드 및 업무 불변식 검증 트리거
-- ==============================================================================
-- 1) 모듈 마감 공통 가드 트리거: 재고 수불, 급여, 세금계산서, 전표 공통 적용
create or replace function app.guard_module_closing_lock() returns trigger language plpgsql as $$
declare
  v_cid uuid;
  v_module text;
  v_date date;
  v_lock_ym date;
begin
  if tg_table_name = 'stock_movement' then
    v_cid := coalesce(new.company_id, old.company_id);
    v_module := 'INVENTORY';
    v_date := coalesce(new.movement_date, old.movement_date);
  elsif tg_table_name = 'payroll_run' then
    v_cid := coalesce(new.company_id, old.company_id);
    v_module := 'PAYROLL';
    v_date := coalesce(new.period_end, old.period_end);
  elsif tg_table_name = 'payroll_result' then
    v_cid := coalesce(new.company_id, old.company_id);
    v_module := 'PAYROLL';
    v_date := coalesce(new.attribution_month, old.attribution_month);
  elsif tg_table_name = 'tax_invoice' then
    v_cid := coalesce(new.company_id, old.company_id);
    v_module := 'SALES';
    v_date := coalesce(new.issue_date, old.issue_date);
  elsif tg_table_name = 'journal_entry' then
    v_cid := coalesce(new.company_id, old.company_id);
    v_module := 'ACCOUNTING';
    v_date := coalesce(new.posting_date, old.posting_date);
  elsif tg_table_name = 'journal_line' then
    v_cid := coalesce(new.company_id, old.company_id);
    v_module := 'ACCOUNTING';
    select j.posting_date into v_date from app.journal_entry j where j.id = coalesce(new.journal_entry_id, old.journal_entry_id);
  else
    return coalesce(new, old);
  end if;

  if v_date is null then
    return coalesce(new, old);
  end if;

  v_lock_ym := date_trunc('month', v_date)::date;

  if exists (
    select 1 from app.module_closing_lock m
    where m.company_id = v_cid
      and (m.module_type = v_module or (v_module = 'SALES' and m.module_type in ('SALES','TAX_INVOICE')))
      and m.lock_year_month = v_lock_ym
      and m.is_locked = true
  ) then
    raise exception '% 모듈의 % 월은 마감(LOCKED)되어 데이터 쓰기/수정이 거부되었습니다', v_module, to_char(v_date, 'YYYY-MM');
  end if;

  return coalesce(new, old);
end; $$;

create trigger guard_closing_stock
  before insert or update or delete on app.stock_movement
  for each row execute function app.guard_module_closing_lock();

create trigger guard_closing_payroll_run
  before insert or update or delete on app.payroll_run
  for each row execute function app.guard_module_closing_lock();

create trigger guard_closing_payroll_result
  before insert or update or delete on app.payroll_result
  for each row execute function app.guard_module_closing_lock();

create trigger guard_closing_tax_invoice
  before insert or update or delete on app.tax_invoice
  for each row execute function app.guard_module_closing_lock();

create trigger guard_closing_journal_entry
  before insert or update or delete on app.journal_entry
  for each row execute function app.guard_module_closing_lock();

create trigger guard_closing_journal_line
  before insert or update or delete on app.journal_line
  for each row execute function app.guard_module_closing_lock();

-- 2) 전표 회계기간 및 확정 검증 트리거
create or replace function app.guard_open_accounting_period() returns trigger language plpgsql as $$
declare
  v_company uuid;
  v_date date;
begin
  if tg_table_name = 'journal_entry' then
    v_company := new.company_id;
    v_date := new.posting_date;
  else
    select j.company_id, j.posting_date into v_company, v_date
    from app.journal_entry j
    where j.id = coalesce(new.journal_entry_id, old.journal_entry_id);
  end if;

  if not exists (
    select 1 from app.accounting_period p
    where p.company_id = v_company
      and v_date between p.starts_on and p.ends_on
      and p.status = 'OPEN'
      and p.cancelled_at is null
  ) then
    raise exception '회계기간이 닫혔거나 정의되지 않았습니다: %', v_date;
  end if;
  return coalesce(new, old);
end; $$;

create trigger guard_journal_period
  before insert or update on app.journal_entry
  for each row execute function app.guard_open_accounting_period();

create trigger guard_journal_line_period
  before insert or update or delete on app.journal_line
  for each row execute function app.guard_open_accounting_period();

create or replace function app.protect_posted_journal() returns trigger language plpgsql as $$
declare
  v_status text;
begin
  if tg_table_name = 'journal_entry' then
    if old.status = 'POSTED' then
      raise exception '확정 전표는 수정하거나 삭제할 수 없습니다';
    end if;
    return coalesce(new, old);
  end if;

  select status into v_status from app.journal_entry where id = coalesce(old.journal_entry_id, new.journal_entry_id);
  if v_status = 'POSTED' then
    raise exception '확정 전표의 분개선은 수정하거나 삭제할 수 없습니다';
  end if;
  return coalesce(new, old);
end; $$;

create trigger protect_posted_entry
  before update or delete on app.journal_entry
  for each row execute function app.protect_posted_journal();

create trigger protect_posted_line
  before insert or update or delete on app.journal_line
  for each row execute function app.protect_posted_journal();

create or replace function app.check_journal_balanced(p_entry uuid) returns void language plpgsql as $$
declare
  v_status text;
  v_count bigint;
  v_debit numeric;
  v_credit numeric;
begin
  select status into v_status from app.journal_entry where id = p_entry;
  if v_status = 'POSTED' then
    select count(*), coalesce(sum(base_debit_amount), 0), coalesce(sum(base_credit_amount), 0)
    into v_count, v_debit, v_credit
    from app.journal_line
    where journal_entry_id = p_entry and cancelled_at is null;

    if v_count = 0 then
      raise exception 'POSTED 전표에는 분개선이 필수입니다';
    end if;
    if v_debit = 0 or v_credit = 0 or v_debit <> v_credit then
      raise exception '전표 차대가 일치하지 않거나 0원입니다: debit %, credit %', v_debit, v_credit;
    end if;
  end if;
end; $$;

create or replace function app.assert_journal_entry_balanced() returns trigger language plpgsql as $$
begin
  perform app.check_journal_balanced(coalesce(new.id, old.id));
  return coalesce(new, old);
end; $$;

create or replace function app.assert_journal_line_balanced() returns trigger language plpgsql as $$
begin
  perform app.check_journal_balanced(coalesce(new.journal_entry_id, old.journal_entry_id));
  return coalesce(new, old);
end; $$;

create constraint trigger assert_entry_balanced
  after insert or update on app.journal_entry
  deferrable initially deferred
  for each row execute function app.assert_journal_entry_balanced();

create constraint trigger assert_lines_balanced
  after insert or update or delete on app.journal_line
  deferrable initially deferred
  for each row execute function app.assert_journal_line_balanced();

-- 3) 세금계산서 발행 전 필수 검증 및 발행 후 불변 트리거
create or replace function app.guard_tax_invoice_lifecycle() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status = 'ISSUED' then
      raise exception '발행(ISSUED)된 세금계산서는 삭제할 수 없습니다 (ID: %)', old.id;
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

  -- 발행 후 수정 금지
  if tg_op = 'UPDATE' and old.status = 'ISSUED' then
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

create trigger guard_tax_invoice_lifecycle
  before insert or update or delete on app.tax_invoice
  for each row execute function app.guard_tax_invoice_lifecycle();

-- 4) 급여 라이프사이클 및 불변 트리거 (FINALIZED/PAID 보호, PAID 시 계좌 암호문 필수)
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

  -- FINALIZED/PAID 상태일 때 핵심 필드 수정 금지
  if tg_op = 'UPDATE' and old.status in ('FINALIZED', 'PAID') then
    if new.period_start is distinct from old.period_start
       or new.period_end is distinct from old.period_end
       or new.formula_version is distinct from old.formula_version
       or new.input_snapshot is distinct from old.input_snapshot
       or new.document_no is distinct from old.document_no then
      raise exception '확정(FINALIZED) 또는 지급(PAID)된 급여 런의 주요 명세는 수정할 수 없습니다';
    end if;
    if old.status = 'PAID' and new.status is distinct from 'PAID' then
      raise exception '지급(PAID) 완료된 급여 런의 상태는 변경할 수 없습니다';
    end if;
  end if;

  return new;
end; $$;

create trigger guard_payroll_run_lifecycle
  before insert or update or delete on app.payroll_run
  for each row execute function app.guard_payroll_run_lifecycle();

create or replace function app.guard_payroll_result_immutability() returns trigger language plpgsql as $$
declare
  v_run_status text;
  v_run_id uuid;
begin
  v_run_id := coalesce(new.payroll_run_id, old.payroll_run_id);
  select status into v_run_status from app.payroll_run where id = v_run_id;

  if v_run_status in ('FINALIZED', 'PAID') then
    raise exception '확정(FINALIZED) 또는 지급(PAID)된 급여 런의 결과(result)는 추가·수정·삭제할 수 없습니다 (Run ID: %)', v_run_id;
  end if;

  return coalesce(new, old);
end; $$;

create trigger guard_payroll_result_immutability
  before insert or update or delete on app.payroll_result
  for each row execute function app.guard_payroll_result_immutability();

create or replace function app.guard_payroll_result_line_immutability() returns trigger language plpgsql as $$
declare
  v_run_status text;
  v_result_id uuid;
begin
  v_result_id := coalesce(new.payroll_result_id, old.payroll_result_id);
  select r.status into v_run_status
  from app.payroll_result pr
  join app.payroll_run r on r.id = pr.payroll_run_id
  where pr.id = v_result_id;

  if v_run_status in ('FINALIZED', 'PAID') then
    raise exception '확정(FINALIZED) 또는 지급(PAID)된 급여 런의 결과 라인(line)은 추가·수정·삭제할 수 없습니다';
  end if;

  return coalesce(new, old);
end; $$;

create trigger guard_payroll_result_line_immutability
  before insert or update or delete on app.payroll_result_line
  for each row execute function app.guard_payroll_result_line_immutability();

-- ==============================================================================
-- 26. 추가 전용(Append-only) 원장 및 감사 로그 보호 트리거
-- ==============================================================================
create or replace function app.protect_posted_stock() returns trigger language plpgsql as $$
begin
  if old.status = 'POSTED' then
    raise exception '게시 수불은 수정/삭제할 수 없습니다';
  end if;
  return coalesce(new, old);
end; $$;

create trigger protect_posted_stock
  before update or delete on app.stock_movement
  for each row execute function app.protect_posted_stock();

create or replace function app.reject_mutation() returns trigger language plpgsql as $$
begin
  raise exception '% 테이블은 추가 전용(Append-only)입니다 (수정/삭제 불가)', tg_table_name;
end; $$;

create trigger append_only_token before update or delete on app.token_ledger for each row execute function app.reject_mutation();
create trigger append_only_leave before update or delete on app.leave_ledger for each row execute function app.reject_mutation();
create trigger append_only_insurance before update or delete on app.insurance_ledger for each row execute function app.reject_mutation();
create trigger append_only_ai_usage before update or delete on app.ai_usage_ledger for each row execute function app.reject_mutation();
create trigger append_only_approval_action before update or delete on app.approval_action for each row execute function app.reject_mutation();
create trigger append_only_audit before update or delete on app.audit_event for each row execute function app.reject_mutation();
create trigger append_only_access before update or delete on app.access_log for each row execute function app.reject_mutation();
create trigger append_only_impersonation_action before update or delete on app.impersonation_action for each row execute function app.reject_mutation();

-- 템플릿 테이블 제거
drop table app._record_template;

-- ==============================================================================
-- 27. 롤 분리, 소유권 확정 및 cobil_app 권한 최소화 DDL
-- ==============================================================================
-- 1) 소유권 이전: 스키마 내 모든 테이블 및 시퀀스는 로그인 불가 소유자 cobil_owner 가 소유
do $$
declare
  r record;
begin
  for r in select tablename from pg_tables where schemaname = 'app' loop
    execute format('alter table app.%I owner to cobil_owner', r.tablename);
  end loop;
  for r in select sequence_name from information_schema.sequences where sequence_schema = 'app' loop
    execute format('alter sequence app.%I owner to cobil_owner', r.sequence_name);
  end loop;
end $$;

-- 2) 기본 사용 권한 부여
grant usage on schema app to cobil_app;
grant usage, select on all sequences in schema app to cobil_app;

-- 3) 앱 롤 cobil_app 권한 최소화 (원장·감사·확정 DELETE/TRUNCATE/TRIGGER 권한 없음, 설정/권한/멤버십 쓰기 금지)
do $$
declare
  r record;
begin
  for r in select tablename from pg_tables where schemaname = 'app' loop
    -- 권한·멤버십·설정 테이블: SELECT만 허용 (쓰기는 SECURITY DEFINER 관리 함수로만)
    if r.tablename in ('membership', 'permission_grant', 'role_grade', 'company_setting') then
      execute format('grant select on app.%I to cobil_app', r.tablename);

    -- 감사 및 로그 테이블: SELECT만 허용 (쓰기는 SECURITY DEFINER 감사 트리거/함수가 대행, DELETE/TRUNCATE/UPDATE 금지)
    elsif r.tablename in ('audit_event', 'access_log', 'impersonation_action', 'request_context', 'ocr_extraction_log') then
      execute format('grant select on app.%I to cobil_app', r.tablename);

    -- 원장 및 불변 확정 테이블: SELECT, INSERT, UPDATE 허용 (DELETE 및 TRUNCATE 절대 금지)
    elsif r.tablename in (
      'journal_entry', 'journal_line', 'stock_movement', 'stock_movement_allocation',
      'stock_balance', 'inventory_valuation_layer', 'token_ledger', 'leave_ledger',
      'insurance_ledger', 'ai_usage_ledger', 'withholding_filing', 'year_end_settlement',
      'tax_invoice', 'tax_invoice_line', 'tax_transmission_attempt',
      'payroll_run', 'payroll_result', 'payroll_result_line', 'approval_action',
      'realtime_signal', 'outbox_event'
    ) then
      execute format('grant select, insert, update on app.%I to cobil_app', r.tablename);

    -- 일반 업무 테이블: SELECT, INSERT, UPDATE, DELETE 허용 (TRUNCATE 없음, TRIGGER 권한 없음)
    else
      execute format('grant select, insert, update, delete on app.%I to cobil_app', r.tablename);
    end if;
  end loop;
end $$;

-- 4) 함수 실행 권한 부여
grant execute on function app.uuidv7() to cobil_app;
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

commit;
