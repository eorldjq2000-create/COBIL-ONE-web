-- 0066_refund_restore_extras.sql: 환불 때 쿠폰 복원과 추가 좌석·부가 옵션 종료 (PGR85)

-- 1. 내부 함수: 회사 컨텍스트 없이 회사 ID로 쿠폰 복원 (SECURITY DEFINER 내부 전용)
create or replace function app.coupon_restore_for_company(
  p_company_id uuid,
  p_invoice_id uuid
) returns integer
language plpgsql volatile security definer
set search_path = pg_catalog, app, pg_temp as $$
declare
  v_r record;
  v_n integer := 0;
begin
  for v_r in
    select id, coupon_id from app.coupon_redemption
     where company_id = p_company_id and subscription_invoice_id = p_invoice_id and status = 'ACTIVE'
     for update
  loop
    update app.coupon_redemption set status = 'REFUNDED', refunded_at = clock_timestamp() where id = v_r.id;
    update app.platform_coupon set current_uses = greatest(current_uses - 1, 0), updated_at = clock_timestamp()
     where id = v_r.coupon_id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

revoke all on function app.coupon_restore_for_company(uuid, uuid) from public;

-- 2. 고객 컨텍스트 쿠폰 복원 함수 재정의
create or replace function app.coupon_restore(p_invoice_id uuid)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, app, pg_temp as $$
declare
  v_company uuid := app.current_company_id();
begin
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'CONTEXT_REQUIRED');
  end if;
  return jsonb_build_object('ok', true, 'restored', app.coupon_restore_for_company(v_company, p_invoice_id));
end;
$$;

revoke all on function app.coupon_restore(uuid) from public;
grant execute on function app.coupon_restore(uuid) to cobil_app;

-- 3. app.operator_refund_finish 재정의 (0062 확장: 쿠폰 복원 및 추가 좌석·부가 옵션 종료)
-- 소유자는 슈퍼유저(마이그레이션 러너 postgres)여야 한다: FORCE RLS 표를 회사 컨텍스트 없이 고친다. 소유자 변경 금지.
create or replace function app.operator_refund_finish(
  p_refund_id uuid,
  p_outcome text,
  p_provider_refund_id text,
  p_failure_reason text
) returns text
language plpgsql security definer set search_path = pg_catalog, app, pg_temp as $$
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

      perform app.coupon_restore_for_company(v_company_id, v_invoice_id);

      update app.entitlement e
         set valid_to = clock_timestamp(), updated_at = clock_timestamp()
        from app.subscription_invoice i
       where i.id = v_invoice_id and i.company_id = v_company_id
         and e.company_id = v_company_id and e.subscription_id = i.subscription_id
         and e.feature_code in ('maxStaff', 'addon_hometax', 'addon_bank')
         and e.cancelled_at is null
         and e.valid_to = ((i.billing_period_end + 1)::timestamp at time zone 'Asia/Seoul')
         and e.valid_to > clock_timestamp();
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
