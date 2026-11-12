-- PGR65C: 수주 없는 직접 출하(SCM 단독)와 소급 매출 전표에 쓰는 칸
ALTER TABLE app.shipment ADD COLUMN IF NOT EXISTS party_id uuid;
ALTER TABLE app.shipment_line ADD COLUMN IF NOT EXISTS unit_price numeric(20,4) CHECK (unit_price IS NULL OR unit_price >= 0);
ALTER TABLE app.shipment_line ADD COLUMN IF NOT EXISTS supply_amount_krw bigint CHECK (supply_amount_krw IS NULL OR supply_amount_krw >= 0);
ALTER TABLE app.shipment_line ADD COLUMN IF NOT EXISTS tax_amount_krw bigint CHECK (tax_amount_krw IS NULL OR tax_amount_krw >= 0);

create or replace function app.claim_module_activation_events(p_limit integer)
returns table(id uuid, company_id uuid, payload jsonb, attempt_count integer)
language sql security definer set search_path = pg_catalog, app, pg_temp as $$
  with picked as (
    select e.id from app.outbox_event e
    where e.topic = 'modules_activated'
      and ((e.status in ('PENDING','RETRY') and e.available_at <= clock_timestamp())
           or (e.status = 'LEASED' and e.leased_until < clock_timestamp()))
    order by e.available_at, e.id
    limit least(greatest(coalesce(p_limit, 50), 1), 200)
    for update skip locked
  )
  update app.outbox_event o
     set status = 'LEASED', leased_until = clock_timestamp() + interval '5 minutes', updated_at = clock_timestamp()
    from picked
   where o.id = picked.id
  returning o.id, o.company_id, o.payload, o.attempt_count;
$$;
revoke all on function app.claim_module_activation_events(integer) from public;
grant execute on function app.claim_module_activation_events(integer) to cobil_app;
