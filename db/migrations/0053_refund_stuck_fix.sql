-- 0053_refund_stuck_fix.sql: RFD 경미 3건 (last_checked_at 추가, operator_refund_stuck DB 시계/정렬, mark_checked 함수)
alter table app.refund add column if not exists last_checked_at timestamptz;

drop function if exists app.operator_refund_stuck(interval, int);

create or replace function app.operator_refund_stuck(
  p_min_age interval,
  p_limit int
) returns table(
  refund_id uuid,
  provider_payment_id text,
  created_at timestamptz,
  older_than_24h boolean
)
language sql volatile security definer set search_path = app, pg_temp as $$
  select
    r.id as refund_id,
    p.provider_payment_id,
    r.created_at,
    (r.created_at <= clock_timestamp() - interval '24 hours') as older_than_24h
  from app.refund r
  join app.payment p on p.id = r.payment_id
  where r.status = 'PG_REQUESTED'
    and r.created_at <= clock_timestamp() - p_min_age
  order by r.last_checked_at asc nulls first, r.created_at asc
  limit least(p_limit, 100);
$$;

create or replace function app.operator_refund_mark_checked(
  p_refund_id uuid
) returns void
language sql volatile security definer set search_path = app, pg_temp as $$
  update app.refund
  set last_checked_at = clock_timestamp()
  where id = p_refund_id and status = 'PG_REQUESTED';
$$;

revoke all on function app.operator_refund_stuck(interval, int) from public;
grant execute on function app.operator_refund_stuck(interval, int) to cobil_admin;

revoke all on function app.operator_refund_mark_checked(uuid) from public;
grant execute on function app.operator_refund_mark_checked(uuid) to cobil_admin;
