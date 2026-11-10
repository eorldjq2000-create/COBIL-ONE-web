-- 0041_realtime_channel_policy.sql
-- PGR34-RT: Realtime 비공개 채널 권한 규칙 (회사 구성원 격리)

create or replace function app.realtime_can_read_company_topic(
  p_topic text,
  p_auth_user_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = app, pg_temp
as $$
  select case
    when p_topic is null or p_auth_user_id is null then false
    when p_topic !~ '^company:[0-9a-f-]{36}$' then false
    when p_topic !~* '^company:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then false
    else exists (
      select 1
      from app.company c
      join app.member m on m.company_id = c.id
      join app.membership ms on ms.member_id = m.id and ms.company_id = c.id
      where c.id = substr(p_topic, 9)::uuid
        and c.status = 'ACTIVE'
        and m.auth_user_id = p_auth_user_id
        and m.status = 'ACTIVE'
        and ms.status = 'ACTIVE'
        and ms.valid_from <= current_date
        and (ms.valid_to is null or ms.valid_to >= current_date)
    )
  end;
$$;

revoke all on function app.realtime_can_read_company_topic(text, uuid) from public;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    grant execute on function app.realtime_can_read_company_topic(text, uuid) to authenticated;
  end if;
  if exists (select 1 from pg_roles where rolname = 'cobil_app') then
    grant execute on function app.realtime_can_read_company_topic(text, uuid) to cobil_app;
  end if;
end $$;

do $$
begin
  if to_regclass('realtime.messages') is not null then
    drop policy if exists company_members_read_broadcast on realtime.messages;
    create policy company_members_read_broadcast on realtime.messages
      for select
      to authenticated
      using (
        realtime.messages.extension = 'broadcast'
        and realtime.messages.topic = (select realtime.topic())
        and app.realtime_can_read_company_topic((select realtime.topic()), (select auth.uid()))
      );
  end if;
end $$;
