-- PGR168-DBFIX: (1) uuidv7 의 pgcrypto 의존 제거 (2) Supabase 에서 pgcrypto 를 extensions 로 되돌림

-- (1) 난수를 pg_catalog.gen_random_uuid()(PG13+ 내장)에서 얻는다. 속성은 0002·0030 과 같게 명시(create or replace 는 생략한 SET 절을 지운다).
create or replace function app.uuidv7()
returns uuid
language plpgsql
volatile
security definer
set search_path = pg_catalog, app
as $$
declare
  ts_hex text;
  rb bytea;
  r text;
begin
  ts_hex := lpad(to_hex(floor(extract(epoch from clock_timestamp()) * 1000)::bigint), 12, '0');
  rb := uuid_send(gen_random_uuid());
  r := encode(rb, 'hex');
  -- r 의 1~3번째·18~32번째 글자와 2번 바이트는 v4 의 버전·변형 비트와 겹치지 않는 순수 난수다.
  return (ts_hex || '7' || substr(r, 1, 3) || substr('89ab', (get_byte(rb, 2) % 4) + 1, 1) || substr(r, 18, 15))::uuid;
end;
$$;

-- (2) Supabase(extensions 스키마가 있는 곳)에서만 pgcrypto 를 표준 위치로 되돌린다. 순수 Postgres 는 그대로.
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'extensions')
     and exists (select 1 from pg_extension e join pg_namespace n on n.oid = e.extnamespace
                 where e.extname = 'pgcrypto' and n.nspname = 'public') then
    alter extension pgcrypto set schema extensions;
  end if;
end $$;

