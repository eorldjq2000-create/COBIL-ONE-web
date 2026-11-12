-- 0062_token_purchase.sql: PGR70 v2 AI 토큰 구매 서버 마이그레이션

-- 1. app.payment 확장 (kind 열 및 제약 추가)
alter table app.payment add column if not exists kind text not null default 'SUBSCRIPTION';
alter table app.payment add constraint payment_kind_check check (kind in ('SUBSCRIPTION','TOKEN'));
alter table app.payment add constraint payment_token_no_invoice check (kind <> 'TOKEN' or subscription_invoice_id is null);

-- 2. app.refund 확장 (refund_qty 열 추가)
alter table app.refund add column if not exists refund_qty bigint check (refund_qty is null or refund_qty > 0);

-- 3. app.token_lot 표 생성
create table if not exists app.token_lot (
  id uuid primary key default app.uuidv7(),
  company_id uuid not null references app.company(id),
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid,
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid,
  row_version bigint not null default 1,
  payment_id uuid not null,
  purchased_qty bigint not null check (purchased_qty > 0),
  remaining_qty bigint not null check (remaining_qty >= 0 and remaining_qty <= purchased_qty),
  paid_krw bigint not null check (paid_krw > 0),
  purchased_at timestamptz not null,
  expires_at timestamptz not null,
  status text not null default 'ACTIVE' check (status in ('ACTIVE','EXHAUSTED','EXPIRED','REFUNDING','REFUNDED')),
  notified_30_at timestamptz,
  notified_7_at timestamptz,
  unique (company_id, payment_id),
  check (expires_at > purchased_at),
  foreign key (company_id, payment_id) references app.payment(company_id, id)
);

create index if not exists token_lot_alloc_idx on app.token_lot(company_id, status, expires_at);
create index if not exists token_lot_sweep_idx on app.token_lot(expires_at) where status = 'ACTIVE';

alter table app.token_lot owner to cobil_owner;
alter table app.token_lot enable row level security;
alter table app.token_lot force row level security;

drop policy if exists token_lot_scope on app.token_lot;
create policy token_lot_scope on app.token_lot
  using (company_id = app.current_company_id())
  with check (company_id = app.current_company_id());

revoke all on app.token_lot from cobil_app;
grant select, insert, update on app.token_lot to cobil_app;

drop trigger if exists touch_audit on app.token_lot;
create trigger touch_audit
  before update on app.token_lot
  for each row execute function app.touch_audit_columns();

drop trigger if exists audit_mutation on app.token_lot;
create trigger audit_mutation
  after insert or update or delete on app.token_lot
  for each row execute function app.record_audit_event();

-- 4. app.token_available 함수 정의 (SECURITY INVOKER)
create or replace function app.token_available(p_company_id uuid)
returns bigint
language sql
set search_path = pg_catalog, app, pg_temp
as $$
  select (
    coalesce((select sum(amount) from app.token_ledger where company_id = p_company_id and cancelled_at is null), 0)
    - coalesce((select sum(amount) from app.token_hold where company_id = p_company_id and status = 'HELD' and cancelled_at is null), 0)
    - coalesce((select sum(remaining_qty) from app.token_lot where company_id = p_company_id and (status = 'REFUNDING' or (status = 'ACTIVE' and expires_at <= clock_timestamp()))), 0)
  )::bigint;
$$;

grant execute on function app.token_available(uuid) to cobil_app, cobil_admin;

-- 5. app.token_lot_allocate 함수 정의 (SECURITY INVOKER)
create or replace function app.token_lot_allocate(p_company_id uuid, p_cost bigint)
returns bigint
language plpgsql
set search_path = pg_catalog, app, pg_temp
as $$
declare
  v_left bigint;
  v_take bigint;
  r record;
begin
  if p_company_id is null or p_cost is null or p_cost <= 0 then
    raise exception using errcode = '22023', message = 'INVALID_TOKEN_ALLOCATION';
  end if;

  v_left := p_cost;
  for r in
    select id, remaining_qty
    from app.token_lot
    where company_id = p_company_id
      and status = 'ACTIVE'
      and remaining_qty > 0
      and expires_at > clock_timestamp()
    order by expires_at, purchased_at, id
    for update
  loop
    exit when v_left = 0;
    v_take := least(r.remaining_qty, v_left);
    update app.token_lot
    set remaining_qty = remaining_qty - v_take,
        status = case when remaining_qty - v_take = 0 then 'EXHAUSTED' else status end,
        updated_at = clock_timestamp()
    where id = r.id;
    v_left := v_left - v_take;
  end loop;

  return p_cost - v_left;
end;
$$;

grant execute on function app.token_lot_allocate(uuid, bigint) to cobil_app;

-- 6. app.token_lot_sweep 함수 정의 (SECURITY DEFINER)
create or replace function app.token_lot_sweep(p_limit integer)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, app, pg_temp
as $$
declare
  v_limit integer;
  v_scanned integer := 0;
  v_n30 integer := 0;
  v_n7 integer := 0;
  v_expired integer := 0;
  c record;
  l app.token_lot%rowtype;
begin
  v_limit := least(greatest(coalesce(p_limit, 200), 1), 1000);

  for c in
    select t.id, t.company_id
    from app.token_lot t
    where t.status = 'ACTIVE'
      and (
        t.expires_at <= clock_timestamp()
        or (
          t.remaining_qty > 0
          and (
            (t.notified_7_at is null and t.expires_at <= clock_timestamp() + interval '7 days')
            or (t.notified_30_at is null and t.expires_at <= clock_timestamp() + interval '30 days')
          )
        )
      )
    order by t.expires_at, t.id
    limit v_limit
  loop
    perform pg_advisory_xact_lock(hashtextextended('ai_token:' || c.company_id::text, 0));

    select * into l
    from app.token_lot
    where id = c.id and status = 'ACTIVE'
    for update;

    if not found then
      continue;
    end if;

    v_scanned := v_scanned + 1;

    if l.expires_at <= clock_timestamp() then
      if l.remaining_qty > 0 then
        insert into app.token_ledger (
          company_id, event_type, amount, source_type, source_id, idempotency_key
        ) values (
          l.company_id, 'EXPIRY', -l.remaining_qty, 'token_lot', l.id, 'token_expiry:' || l.id::text
        ) on conflict (company_id, idempotency_key) do nothing;

        insert into app.outbox_event (
          id, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload
        ) values (
          app.uuidv7(), l.company_id, 'token_lot_expired', 'token_lot', l.id,
          'token_lot_expired:' || l.id::text,
          jsonb_build_object('lotId', l.id, 'expiredQty', l.remaining_qty, 'expiresAt', l.expires_at)
        ) on conflict (company_id, topic, dedupe_key) do nothing;
      end if;

      update app.token_lot
      set remaining_qty = 0, status = 'EXPIRED', updated_at = clock_timestamp()
      where id = l.id;

      v_expired := v_expired + 1;
    elsif l.remaining_qty > 0 and l.notified_7_at is null and l.expires_at <= clock_timestamp() + interval '7 days' then
      insert into app.outbox_event (
        id, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload
      ) values (
        app.uuidv7(), l.company_id, 'token_lot_expiring', 'token_lot', l.id,
        'token_lot_expiring:' || l.id::text || ':7',
        jsonb_build_object('lotId', l.id, 'daysLeft', 7, 'remaining', l.remaining_qty, 'expiresAt', l.expires_at)
      ) on conflict (company_id, topic, dedupe_key) do nothing;

      update app.token_lot
      set notified_7_at = clock_timestamp(),
          notified_30_at = coalesce(notified_30_at, clock_timestamp()),
          updated_at = clock_timestamp()
      where id = l.id;

      v_n7 := v_n7 + 1;
    elsif l.remaining_qty > 0 and l.notified_30_at is null and l.expires_at <= clock_timestamp() + interval '30 days' then
      insert into app.outbox_event (
        id, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload
      ) values (
        app.uuidv7(), l.company_id, 'token_lot_expiring', 'token_lot', l.id,
        'token_lot_expiring:' || l.id::text || ':30',
        jsonb_build_object('lotId', l.id, 'daysLeft', 30, 'remaining', l.remaining_qty, 'expiresAt', l.expires_at)
      ) on conflict (company_id, topic, dedupe_key) do nothing;

      update app.token_lot
      set notified_30_at = clock_timestamp(),
          updated_at = clock_timestamp()
      where id = l.id;

      v_n30 := v_n30 + 1;
    end if;
  end loop;

  return jsonb_build_object('scanned', v_scanned, 'noticed30', v_n30, 'noticed7', v_n7, 'expired', v_expired);
end;
$$;

revoke all on function app.token_lot_sweep(integer) from public;
grant execute on function app.token_lot_sweep(integer) to cobil_app;

-- 7. app.notify_billing_event 재정의 (0059 확장)
create or replace function app.notify_billing_event()
returns trigger
language plpgsql
set search_path = app, pg_temp
as $$
declare
  v_title text;
  v_body text;
  v_priority text;
begin
  if NEW.topic = 'payment_failed' then
    v_title := '결제에 실패했습니다';
    v_body := '카드 결제가 완료되지 않았습니다. 결제 화면에서 결제 수단을 확인해 주세요.';
    v_priority := 'HIGH';
  elsif NEW.topic = 'renewal_price_increase' then
    v_title := '요금이 올라 자동결제를 멈췄습니다';
    v_body := '다음 결제 금액이 ' || to_char((NEW.payload->>'previousKrw')::numeric, 'FM999,999,999,999') || '원에서 ' || to_char((NEW.payload->>'newKrw')::numeric, 'FM999,999,999,999') || '원으로 올라 자동결제를 하지 않았습니다. 결제 화면에서 확인해 주세요.';
    v_priority := 'HIGH';
  elsif NEW.topic = 'payment_refunded' then
    v_title := '환불이 완료되었습니다';
    v_body := to_char((NEW.payload->>'amountKrw')::numeric, 'FM999,999,999,999') || '원이 환불되었습니다. 카드사에 따라 3~7영업일 걸릴 수 있습니다.';
    v_priority := 'NORMAL';
  elsif NEW.topic = 'token_lot_expiring' then
    v_title := 'AI 토큰이 곧 만료됩니다';
    v_body := to_char((NEW.payload->>'remaining')::numeric, 'FM999,999,999,999') || '개가 ' || (NEW.payload->>'daysLeft') || '일 안에 소멸합니다. 기한 안에 사용해 주세요.';
    v_priority := 'NORMAL';
  elsif NEW.topic = 'token_lot_expired' then
    v_title := 'AI 토큰이 소멸했습니다';
    v_body := to_char((NEW.payload->>'expiredQty')::numeric, 'FM999,999,999,999') || '개가 유효기간 1년이 지나 소멸했습니다.';
    v_priority := 'NORMAL';
  else
    return NEW;
  end if;

  insert into app.notification_inbox (
    company_id,
    recipient_member_id,
    title,
    body,
    action_url,
    notification_type,
    priority
  )
  select distinct
    NEW.company_id,
    g.member_id,
    v_title,
    v_body,
    '/billing',
    'BILLING',
    v_priority
  from app.permission_grant g
  join app.member m
    on m.id = g.member_id
   and m.company_id = g.company_id
   and m.status = 'ACTIVE'
   and m.cancelled_at is null
  where g.company_id = NEW.company_id
    and g.resource_type = 'payment'
    and g.action in ('create','update')
    and g.scope_type = 'COMPANY'
    and g.cancelled_at is null
    and g.valid_from <= clock_timestamp()
    and (g.valid_to is null or g.valid_to > clock_timestamp());

  return NEW;
end;
$$;

drop trigger if exists outbox_billing_notify on app.outbox_event;
create trigger outbox_billing_notify
  after insert on app.outbox_event
  for each row
  when (NEW.topic in ('payment_failed','renewal_price_increase','payment_refunded','token_lot_expiring','token_lot_expired'))
  execute function app.notify_billing_event();

-- 8. app.operator_set_platform_setting 재정의 (0057 확장)
create or replace function app.operator_set_platform_setting(
  p_operator_id uuid,
  p_key text,
  p_value jsonb
) returns jsonb
language plpgsql security definer set search_path = app, pg_temp as $$
begin
  if p_operator_id is null or not exists (
    select 1 from app.platform_operator where id = p_operator_id and status = 'ACTIVE'
  ) then
    raise exception using errcode = 'P0001', message = 'OPERATOR_INACTIVE';
  end if;

  if jsonb_typeof(p_value) <> 'number' then
    raise exception using errcode = 'P0001', message = 'INVALID_REQUEST';
  end if;

  if (p_value::text::numeric <> trunc(p_value::text::numeric)) then
    raise exception using errcode = 'P0001', message = 'INVALID_REQUEST';
  end if;

  if p_key in ('token_cost.ai_execute', 'token_cost.ocr_business_card') then
    if (p_value::text::numeric < 1) or (p_value::text::numeric > 1000) then
      raise exception using errcode = 'P0001', message = 'INVALID_REQUEST';
    end if;
  elsif p_key in (
    'billing.module_price_core',
    'billing.module_price_scm',
    'billing.module_price_production',
    'billing.module_price_sales',
    'billing.module_price_finance',
    'billing.module_price_hr',
    'billing.module_price_approval',
    'billing.module_price_qms'
  ) then
    if (p_value::text::numeric < 0) or (p_value::text::numeric > 10000000) then
      raise exception using errcode = 'P0001', message = 'INVALID_REQUEST';
    end if;
  elsif p_key = 'billing.token_price_milli_krw' then
    if (p_value::text::numeric < 1) or (p_value::text::numeric > 100000) then
      raise exception using errcode = 'P0001', message = 'INVALID_REQUEST';
    end if;
  elsif p_key in ('billing.token_discount_pct_mid', 'billing.token_discount_pct_high') then
    if (p_value::text::numeric < 0) or (p_value::text::numeric > 90) then
      raise exception using errcode = 'P0001', message = 'INVALID_REQUEST';
    end if;
  elsif p_key = 'billing.token_max_quantity' then
    if (p_value::text::numeric < 100) or (p_value::text::numeric > 10000000) then
      raise exception using errcode = 'P0001', message = 'INVALID_REQUEST';
    end if;
  else
    raise exception using errcode = 'P0001', message = 'INVALID_REQUEST';
  end if;

  insert into app.platform_setting (setting_key, value, updated_at, updated_by)
  values (p_key, p_value, clock_timestamp(), p_operator_id)
  on conflict (setting_key) do update
    set value = EXCLUDED.value,
        updated_at = clock_timestamp(),
        updated_by = EXCLUDED.updated_by;

  if not app.record_operator_audit(p_operator_id, NULL, 'PLATFORM_SETTING_SET', true) then
    raise exception using errcode = 'P0001', message = 'AUDIT_UNAVAILABLE';
  end if;

  return jsonb_build_object('key', p_key, 'value', p_value);
end;
$$;

revoke all on function app.operator_set_platform_setting(uuid, text, jsonb) from public;
grant execute on function app.operator_set_platform_setting(uuid, text, jsonb) to cobil_admin;

-- 9. app.operator_refund_begin 재정의 (0052 확장)
create or replace function app.operator_refund_begin(
  p_operator_id uuid,
  p_payment_id uuid,
  p_reason text
) returns jsonb
language plpgsql security definer set search_path = app, pg_temp as $$
declare
  v_company_id uuid;
  v_amount_krw bigint;
  v_provider_payment_id text;
  v_payment_status text;
  v_refund_id uuid;
  v_kind text;
  v_lot_id uuid;
  v_lot_status text;
  v_purchased bigint;
  v_remaining bigint;
  v_purchased_at timestamptz;
  v_expires_at timestamptz;
  v_token_qty bigint := null;
begin
  if p_operator_id is null or not exists (
    select 1 from app.platform_operator where id = p_operator_id and status = 'ACTIVE'
  ) then
    raise exception using errcode = 'P0001', message = 'OPERATOR_INACTIVE';
  end if;

  if p_reason is null or btrim(p_reason) = '' or length(p_reason) > 200 then
    raise exception using errcode = 'P0001', message = 'INVALID_REQUEST';
  end if;

  select company_id, amount_krw, provider_payment_id, status, kind
  into v_company_id, v_amount_krw, v_provider_payment_id, v_payment_status, v_kind
  from app.payment
  where id = p_payment_id
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'PAYMENT_NOT_FOUND';
  end if;

  if exists (
    select 1 from app.refund
    where payment_id = p_payment_id and status in ('PENDING', 'PG_REQUESTED')
  ) then
    raise exception using errcode = 'P0001', message = 'REFUND_IN_PROGRESS';
  end if;

  if v_payment_status <> 'PAID' then
    raise exception using errcode = 'P0001', message = 'PAYMENT_NOT_REFUNDABLE';
  end if;

  if v_kind = 'TOKEN' then
    perform pg_advisory_xact_lock(hashtextextended('ai_token:' || v_company_id::text, 0));

    select id, status, purchased_qty, remaining_qty, purchased_at, expires_at
    into v_lot_id, v_lot_status, v_purchased, v_remaining, v_purchased_at, v_expires_at
    from app.token_lot
    where company_id = v_company_id and payment_id = p_payment_id
    for update;

    if not found or v_lot_status <> 'ACTIVE' or v_remaining = 0 then
      raise exception using errcode = 'P0001', message = 'TOKEN_NOTHING_TO_REFUND';
    end if;

    if clock_timestamp() > v_purchased_at + interval '7 days' or v_expires_at <= clock_timestamp() then
      raise exception using errcode = 'P0001', message = 'TOKEN_REFUND_WINDOW_CLOSED';
    end if;

    if v_remaining <> v_purchased then
      raise exception using errcode = 'P0001', message = 'TOKEN_PARTIAL_REFUND_UNSUPPORTED';
    end if;

    update app.token_lot
    set status = 'REFUNDING', updated_at = clock_timestamp()
    where id = v_lot_id;

    v_token_qty := v_remaining;
  end if;

  v_refund_id := gen_random_uuid();
  insert into app.refund (
    id, company_id, payment_id, amount_krw, reason, status, requested_by, refund_qty
  ) values (
    v_refund_id, v_company_id, p_payment_id, v_amount_krw, btrim(p_reason), 'PG_REQUESTED', p_operator_id, v_token_qty
  );

  if not app.record_operator_audit(p_operator_id, v_company_id, 'REFUND_REQUEST', true) then
    raise exception using errcode = 'P0001', message = 'AUDIT_UNAVAILABLE';
  end if;

  return jsonb_build_object(
    'refundId', v_refund_id,
    'providerPaymentId', v_provider_payment_id,
    'companyId', v_company_id
  );
end;
$$;

revoke all on function app.operator_refund_begin(uuid, uuid, text) from public;
grant execute on function app.operator_refund_begin(uuid, uuid, text) to cobil_admin;

-- 10. app.operator_refund_finish 재정의 (0052 확장)
create or replace function app.operator_refund_finish(
  p_refund_id uuid,
  p_outcome text,
  p_provider_refund_id text,
  p_failure_reason text
) returns text
language plpgsql security definer set search_path = app, pg_temp as $$
declare
  v_company_id uuid;
  v_payment_id uuid;
  v_amount_krw bigint;
  v_refund_status text;
  v_invoice_id uuid;
  v_kind text;
  v_token_qty bigint;
  v_lot_id uuid;
  v_lot_status text;
  v_purchase_ledger uuid;
begin
  if p_outcome not in ('SUCCEEDED', 'REJECTED', 'STUCK') then
    raise exception using errcode = 'P0001', message = 'INVALID_REQUEST';
  end if;

  select company_id, payment_id, amount_krw, status, refund_qty
  into v_company_id, v_payment_id, v_amount_krw, v_refund_status, v_token_qty
  from app.refund
  where id = p_refund_id
  for update;

  if not found or v_refund_status <> 'PG_REQUESTED' then
    return 'NOOP';
  end if;

  select kind into v_kind from app.payment where id = v_payment_id;

  if p_outcome = 'SUCCEEDED' then
    update app.refund
    set status = 'COMPLETED',
        provider_refund_id = coalesce(p_provider_refund_id, provider_refund_id),
        completed_at = clock_timestamp(),
        updated_at = clock_timestamp()
    where id = p_refund_id;

    update app.payment
    set status = 'REFUNDED', updated_at = clock_timestamp()
    where id = v_payment_id and status = 'PAID';

    if v_kind = 'TOKEN' then
      perform pg_advisory_xact_lock(hashtextextended('ai_token:' || v_company_id::text, 0));

      select id, status into v_lot_id, v_lot_status
      from app.token_lot
      where company_id = v_company_id and payment_id = v_payment_id
      for update;

      if found and v_lot_status = 'REFUNDING' then
        select id into v_purchase_ledger
        from app.token_ledger
        where company_id = v_company_id
          and idempotency_key = 'token_purchase:' || v_payment_id::text;

        insert into app.token_ledger (
          company_id, event_type, amount, source_type, source_id, reversal_of_id, idempotency_key
        ) values (
          v_company_id, 'REFUND', -v_token_qty, 'token_lot', v_lot_id, v_purchase_ledger, 'token_refund:' || p_refund_id::text
        ) on conflict (company_id, idempotency_key) do nothing;

        update app.token_lot
        set remaining_qty = 0, status = 'REFUNDED', updated_at = clock_timestamp()
        where id = v_lot_id;
      end if;
    end if;

    select subscription_invoice_id into v_invoice_id
    from app.payment where id = v_payment_id;

    if v_invoice_id is not null then
      update app.subscription_invoice
      set status = 'VOID', updated_at = clock_timestamp()
      where id = v_invoice_id and company_id = v_company_id;

      update app.subscription
      set status = 'CANCELLED', updated_at = clock_timestamp()
      where company_id = v_company_id and id = (
        select subscription_id from app.subscription_invoice
        where id = v_invoice_id and company_id = v_company_id
      );
    end if;

    insert into app.outbox_event (
      id, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload
    ) values (
      app.uuidv7(), v_company_id, 'payment_refunded', 'payment', v_payment_id,
      'payment_refunded:' || p_refund_id::text,
      jsonb_build_object('refundId', p_refund_id, 'paymentId', v_payment_id, 'amountKrw', v_amount_krw)
    ) on conflict (company_id, topic, dedupe_key) do nothing;

    return 'COMPLETED';
  elsif p_outcome = 'REJECTED' then
    update app.refund
    set status = 'FAILED',
        failure_reason = left(coalesce(p_failure_reason, 'REJECTED'), 200),
        updated_at = clock_timestamp()
    where id = p_refund_id;

    if v_kind = 'TOKEN' then
      update app.token_lot
      set status = 'ACTIVE', updated_at = clock_timestamp()
      where company_id = v_company_id and payment_id = v_payment_id and status = 'REFUNDING';
    end if;

    return 'FAILED';
  else
    -- STUCK
    insert into app.outbox_event (
      id, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload
    ) values (
      app.uuidv7(), v_company_id, 'refund_stuck', 'refund', p_refund_id,
      'refund_stuck:' || p_refund_id::text,
      jsonb_build_object('refundId', p_refund_id, 'paymentId', v_payment_id, 'reason', p_failure_reason)
    ) on conflict (company_id, topic, dedupe_key) do nothing;

    return 'STUCK';
  end if;
end;
$$;

revoke all on function app.operator_refund_finish(uuid, text, text, text) from public;
grant execute on function app.operator_refund_finish(uuid, text, text, text) to cobil_admin;
