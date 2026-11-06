-- 0006_realtime_fx.sql
-- PGR2D: 실시간 변경 신호(Supabase Broadcast) 및 환율 수집/스냅샷

-- 1. realtime_signal 테이블에 claim_token 열 추가
alter table app.realtime_signal add column if not exists claim_token uuid;

-- 2. 신호 적재 트리거 함수
create or replace function app.emit_realtime_signal()
returns trigger
language plpgsql
security definer
set search_path = app, pg_temp
as $$
begin
  insert into app.realtime_signal (
    company_id,
    branch_id,
    resource_type,
    resource_id,
    change_kind,
    event_version
  ) values (
    NEW.company_id,
    NEW.branch_id,
    TG_TABLE_NAME,
    NEW.id,
    lower(TG_OP),
    NEW.row_version
  );
  return NEW;
end;
$$;

-- 트리거 부착 (sales_order, shipment, journal_entry, stock_movement)
drop trigger if exists emit_realtime_signal on app.sales_order;
create trigger emit_realtime_signal
  after insert or update on app.sales_order
  for each row execute function app.emit_realtime_signal();

drop trigger if exists emit_realtime_signal on app.shipment;
create trigger emit_realtime_signal
  after insert or update on app.shipment
  for each row execute function app.emit_realtime_signal();

drop trigger if exists emit_realtime_signal on app.journal_entry;
create trigger emit_realtime_signal
  after insert or update on app.journal_entry
  for each row execute function app.emit_realtime_signal();

drop trigger if exists emit_realtime_signal on app.stock_movement;
create trigger emit_realtime_signal
  after insert or update on app.stock_movement
  for each row execute function app.emit_realtime_signal();

-- 3. 신호 선점 함수 (claim_realtime_signals)
create or replace function app.claim_realtime_signals(p_limit int)
returns setof app.realtime_signal
language plpgsql
security definer
set search_path = app, pg_temp
as $$
declare
  v_claim_token uuid;
begin
  if p_limit is null or p_limit < 1 or p_limit > 500 then
    raise exception 'p_limit must be between 1 and 500';
  end if;

  v_claim_token := app.uuidv7();

  return query
  with target as (
    select id
    from app.realtime_signal
    where status = 'PENDING'
      and available_at <= clock_timestamp()
    order by available_at, id
    limit p_limit
    for update skip locked
  )
  update app.realtime_signal s
  set attempt_count = s.attempt_count + 1,
      available_at = clock_timestamp() + interval '60 seconds',
      claim_token = v_claim_token
  from target
  where s.id = target.id
  returning s.*;
end;
$$;

-- 4. 신호 완료 처리 함수 (complete_realtime_signal)
create or replace function app.complete_realtime_signal(
  p_id uuid,
  p_claim_token uuid,
  p_ok boolean
)
returns boolean
language plpgsql
security definer
set search_path = app, pg_temp
as $$
declare
  v_updated int;
begin
  if p_ok then
    update app.realtime_signal
    set status = 'PUBLISHED',
        published_at = clock_timestamp()
    where id = p_id
      and claim_token = p_claim_token
      and status = 'PENDING';
  else
    update app.realtime_signal
    set status = case when attempt_count >= 10 then 'FAILED' else 'PENDING' end,
        available_at = case
          when attempt_count >= 10 then available_at
          else clock_timestamp() + (least(power(2, attempt_count), 600)::text || ' seconds')::interval
        end
    where id = p_id
      and claim_token = p_claim_token
      and status = 'PENDING';
  end if;

  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;

-- 5. 환율 일괄 적재 함수 (store_exchange_rates)
-- ponytail: 회사×통화×일 행이 쌓인다(1,000개사×23통화×365일 ≈ 840만 행/년), 많아지면 회사 무관 공용 표로 옮긴다.
create or replace function app.store_exchange_rates(
  p_rate_date date,
  p_rows jsonb,
  p_source text
)
returns integer
language plpgsql
security definer
set search_path = app, pg_temp
as $$
declare
  v_inserted int;
begin
  with active_companies as (
    select id as company_id from app.company where status = 'ACTIVE'
  ),
  parsed_rows as (
    select
      elem->>'currency' as from_currency,
      coalesce(elem->>'krwPerUnit', elem->>'rate')::numeric(20,10) as rate
    from jsonb_array_elements(p_rows) as elem
    where (elem->>'currency') ~ '^[A-Z]{3}$'
      and (elem->>'currency') <> 'KRW'
  ),
  ins as (
    insert into app.exchange_rate_snapshot (
      company_id,
      from_currency,
      to_currency,
      rate,
      direction,
      rate_date,
      source
    )
    select
      c.company_id,
      r.from_currency,
      'KRW',
      r.rate,
      'KRW_PER_UNIT',
      p_rate_date,
      p_source
    from active_companies c
    cross join parsed_rows r
    on conflict (company_id, from_currency, to_currency, rate_date, source)
    do nothing
    returning 1
  )
  select count(*)::integer into v_inserted from ins;

  return v_inserted;
end;
$$;

-- 6. 권한 부여
grant execute on function app.claim_realtime_signals(integer) to cobil_app;
grant execute on function app.complete_realtime_signal(uuid, uuid, boolean) to cobil_app;
grant execute on function app.store_exchange_rates(date, jsonb, text) to cobil_app;
grant execute on function app.emit_realtime_signal() to cobil_app;
