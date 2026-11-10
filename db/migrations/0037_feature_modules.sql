-- 0037_feature_modules.sql
-- W4 묶음 단위 회사별 기능 모듈 온오프 플래그 체계 (PGR24-WL4)

create table if not exists app.company_feature_module (
  company_id uuid not null references app.company(id) on delete cascade,
  module_id text not null,
  enabled boolean not null default true,
  updated_at timestamptz not null default clock_timestamp(),
  created_at timestamptz not null default clock_timestamp(),
  primary key (company_id, module_id)
);

alter table app.company_feature_module enable row level security;
alter table app.company_feature_module force row level security;

-- cobil_app 권한: 자기 회사 행 읽기만 가능, 쓰기는 불가
grant select on app.company_feature_module to cobil_app;
revoke insert, update, delete on app.company_feature_module from cobil_app;

drop policy if exists company_feature_module_select on app.company_feature_module;
create policy company_feature_module_select on app.company_feature_module
  for select to cobil_app
  using (company_id = app.current_company_id());

-- 쓰기는 운영자 함수(security definer)로만 수행
create or replace function app.set_company_feature_module(
  p_company_id uuid,
  p_module_id text,
  p_enabled boolean
) returns void
language plpgsql
security definer
set search_path = pg_catalog, app, pg_temp as $$
declare
  v_is_op boolean := false;
begin
  if p_company_id is null or p_module_id is null or p_enabled is null then
    raise exception using errcode = '22023', message = 'INVALID_MODULE_INPUT';
  end if;

  if session_user = 'cobil_app' then
    select exists(
      select 1 from app.platform_operator
      where auth_user_id = app.current_actor_id() and status = 'ACTIVE'
    ) into v_is_op;
    if not v_is_op then
      raise exception using errcode = '42501', message = 'OPERATOR_REQUIRED';
    end if;
  end if;

  insert into app.company_feature_module(company_id, module_id, enabled, updated_at)
  values (p_company_id, upper(trim(p_module_id)), p_enabled, clock_timestamp())
  on conflict (company_id, module_id)
  do update set enabled = excluded.enabled, updated_at = clock_timestamp();
end;
$$;

revoke all on function app.set_company_feature_module(uuid, text, boolean) from public;
grant execute on function app.set_company_feature_module(uuid, text, boolean) to postgres, cobil_app;
