-- 0065_platform_coupon.sql: 플랫폼 전역 쿠폰 저장소와 사용 기록·복원 함수 (PGR81)

create table if not exists app.platform_coupon (
  id uuid primary key default app.uuidv7(),
  code text not null unique check (code ~ '^[A-Z0-9_-]{3,30}$'),
  name text not null default '',
  discount_type text not null check (discount_type in ('FIXED_AMOUNT','PERCENTAGE')),
  discount_amount_krw bigint not null default 0 check (discount_amount_krw >= 0),
  discount_rate numeric(5,2) not null default 0 check (discount_rate between 0 and 100),
  applies text not null default 'FIRST' check (applies in ('FIRST','RECURRING')),
  months integer check (months is null or months > 0),
  modules text[] not null default '{}',
  max_uses integer check (max_uses is null or max_uses > 0),
  current_uses integer not null default 0 check (current_uses >= 0),
  per_company_limit integer not null default 1 check (per_company_limit > 0),
  valid_from timestamptz not null,
  valid_to timestamptz not null,
  status text not null default 'ACTIVE' check (status in ('ACTIVE','DISABLED')),
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid references app.platform_operator(id),
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid references app.platform_operator(id),
  check (valid_to >= valid_from),
  check ((discount_type = 'FIXED_AMOUNT' and discount_amount_krw > 0 and discount_rate = 0)
      or (discount_type = 'PERCENTAGE' and discount_rate > 0 and discount_amount_krw = 0))
);

alter table app.platform_coupon enable row level security;
revoke all on app.platform_coupon from public;
revoke all on app.platform_coupon from cobil_app;
create index if not exists platform_coupon_created_by_idx on app.platform_coupon (created_by);
create index if not exists platform_coupon_updated_by_idx on app.platform_coupon (updated_by);

alter table app.coupon_redemption
  add column if not exists payment_id uuid,
  add column if not exists original_amount_krw bigint not null default 0 check (original_amount_krw >= 0),
  add column if not exists final_amount_krw bigint not null default 0 check (final_amount_krw >= 0),
  add column if not exists status text not null default 'ACTIVE' check (status in ('ACTIVE','REFUNDED')),
  add column if not exists refunded_at timestamptz;

alter table app.coupon_redemption
  add constraint coupon_redemption_refund_state check ((status = 'REFUNDED') = (refunded_at is not null)),
  add constraint coupon_redemption_platform_coupon_fk foreign key (coupon_id) references app.platform_coupon(id),
  add constraint coupon_redemption_payment_fk foreign key (company_id, payment_id) references app.payment(company_id, id);

create index if not exists coupon_redemption_coupon_idx on app.coupon_redemption (coupon_id, company_id, status);
create index if not exists coupon_redemption_payment_idx on app.coupon_redemption (company_id, payment_id);

-- 1. 조회: 현재 회사 컨텍스트에서 코드로 전역 쿠폰과 그 회사의 사용 횟수·첫 결제 여부
create or replace function app.coupon_lookup(p_code text)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, app, pg_temp as $$
declare
  v_company uuid := app.current_company_id();
  v_c app.platform_coupon;
  v_used integer;
  v_first boolean;
begin
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'CONTEXT_REQUIRED');
  end if;
  select * into v_c from app.platform_coupon where code = upper(btrim(coalesce(p_code, '')));
  if not found then
    return jsonb_build_object('ok', false, 'error', 'COUPON_NOT_FOUND');
  end if;
  select count(*)::int into v_used from app.coupon_redemption
   where company_id = v_company and coupon_id = v_c.id and status = 'ACTIVE' and cancelled_at is null;
  select not exists (
    select 1 from app.payment
     where company_id = v_company and status in ('PAID','PARTIALLY_REFUNDED','REFUNDED')
  ) into v_first;
  return jsonb_build_object(
    'ok', true,
    'coupon', jsonb_build_object(
      'id', v_c.id, 'code', v_c.code, 'discount_type', v_c.discount_type,
      'discount_amount_krw', v_c.discount_amount_krw, 'discount_rate', v_c.discount_rate,
      'applies', v_c.applies, 'modules', to_jsonb(v_c.modules), 'max_uses', v_c.max_uses,
      'current_uses', v_c.current_uses, 'per_company_limit', v_c.per_company_limit,
      'valid_from', v_c.valid_from, 'valid_to', v_c.valid_to, 'status', v_c.status),
    'company_active_redemptions', v_used,
    'is_first_payment', v_first);
end $$;

-- 2. 사용 기록: 쿠폰 행 잠금 → 같은 청구서 기록이 있으면 멱등 반환 → 한도 재확인 → 기록 + 횟수 +1
create or replace function app.coupon_redeem(
  p_coupon_id uuid, p_invoice_id uuid, p_payment_id uuid,
  p_discount_krw bigint, p_original_krw bigint, p_final_krw bigint)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, app, pg_temp as $$
declare
  v_company uuid := app.current_company_id();
  v_c app.platform_coupon;
  v_existing record;
  v_used integer;
  v_id uuid;
begin
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'CONTEXT_REQUIRED');
  end if;
  if p_invoice_id is null or p_discount_krw is null or p_original_krw is null or p_final_krw is null
     or p_discount_krw <= 0 or p_final_krw <= 0 or p_original_krw - p_discount_krw <> p_final_krw then
    return jsonb_build_object('ok', false, 'error', 'COUPON_AMOUNT_INVALID');
  end if;
  if not exists (select 1 from app.subscription_invoice where id = p_invoice_id and company_id = v_company) then
    return jsonb_build_object('ok', false, 'error', 'INVOICE_NOT_FOUND');
  end if;
  select * into v_c from app.platform_coupon where id = p_coupon_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'COUPON_NOT_FOUND');
  end if;
  select id, status into v_existing from app.coupon_redemption
   where company_id = v_company and coupon_id = v_c.id and subscription_invoice_id = p_invoice_id;
  if found then
    return jsonb_build_object('ok', true, 'already_redeemed', true,
      'redemption_id', v_existing.id, 'status', v_existing.status);
  end if;
  if v_c.status <> 'ACTIVE' then
    return jsonb_build_object('ok', false, 'error', 'COUPON_INACTIVE');
  end if;
  if clock_timestamp() < v_c.valid_from then
    return jsonb_build_object('ok', false, 'error', 'COUPON_NOT_STARTED');
  end if;
  if clock_timestamp() > v_c.valid_to then
    return jsonb_build_object('ok', false, 'error', 'COUPON_EXPIRED');
  end if;
  if v_c.max_uses is not null and v_c.current_uses >= v_c.max_uses then
    return jsonb_build_object('ok', false, 'error', 'COUPON_MAX_REDEMPTIONS_REACHED');
  end if;
  select count(*)::int into v_used from app.coupon_redemption
   where company_id = v_company and coupon_id = v_c.id and status = 'ACTIVE' and cancelled_at is null;
  if v_used >= v_c.per_company_limit then
    return jsonb_build_object('ok', false, 'error', 'COUPON_COMPANY_LIMIT_REACHED');
  end if;
  -- 결제 완료 처리가 지금 결제를 먼저 PAID 로 바꿀 수 있으므로 지금 결제(p_payment_id)는 세지 않는다
  if v_c.applies = 'FIRST' and exists (
    select 1 from app.payment
     where company_id = v_company and status in ('PAID','PARTIALLY_REFUNDED','REFUNDED')
       and id is distinct from p_payment_id
  ) then
    return jsonb_build_object('ok', false, 'error', 'COUPON_FIRST_PAYMENT_ONLY');
  end if;
  insert into app.coupon_redemption (company_id, coupon_id, subscription_invoice_id, payment_id,
    discount_applied_krw, original_amount_krw, final_amount_krw)
  values (v_company, v_c.id, p_invoice_id, p_payment_id, p_discount_krw, p_original_krw, p_final_krw)
  returning id into v_id;
  update app.platform_coupon set current_uses = current_uses + 1, updated_at = clock_timestamp()
   where id = v_c.id;
  return jsonb_build_object('ok', true, 'already_redeemed', false, 'redemption_id', v_id, 'status', 'ACTIVE');
end $$;

-- 3. 복원: 그 청구서의 ACTIVE 기록을 REFUNDED 로, 쿠폰 횟수 -1(0 미만 금지). 두 번째 호출은 restored 0
create or replace function app.coupon_restore(p_invoice_id uuid)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, app, pg_temp as $$
declare
  v_company uuid := app.current_company_id();
  v_r record;
  v_n integer := 0;
begin
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'CONTEXT_REQUIRED');
  end if;
  for v_r in
    select id, coupon_id from app.coupon_redemption
     where company_id = v_company and subscription_invoice_id = p_invoice_id and status = 'ACTIVE'
     for update
  loop
    update app.coupon_redemption set status = 'REFUNDED', refunded_at = clock_timestamp() where id = v_r.id;
    update app.platform_coupon set current_uses = greatest(current_uses - 1, 0), updated_at = clock_timestamp()
     where id = v_r.coupon_id;
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'restored', v_n);
end $$;

revoke all on function app.coupon_lookup(text) from public;
revoke all on function app.coupon_redeem(uuid, uuid, uuid, bigint, bigint, bigint) from public;
revoke all on function app.coupon_restore(uuid) from public;
grant execute on function app.coupon_lookup(text) to cobil_app;
grant execute on function app.coupon_redeem(uuid, uuid, uuid, bigint, bigint, bigint) to cobil_app;
grant execute on function app.coupon_restore(uuid) to cobil_app;
