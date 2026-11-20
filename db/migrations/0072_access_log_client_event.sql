-- PGR146: 클라이언트 화면 조회·엑셀 다운로드 접속기록(개인정보 안전성 확보조치 기준 §8). 빈 값 허용 열만 더한다.
alter table app.access_log
  add column screen text,
  add column subject_ids text[],
  add column item_count integer,
  add column search_query text;

alter table app.access_log
  add constraint access_log_screen_len check (screen is null or char_length(screen) <= 64) not valid,
  add constraint access_log_subject_ids_max check (subject_ids is null or cardinality(subject_ids) <= 50) not valid,
  add constraint access_log_item_count_nonneg check (item_count is null or item_count >= 0) not valid,
  add constraint access_log_search_query_len check (search_query is null or char_length(search_query) <= 200) not valid;

create or replace function app.record_client_access(
  p_kind text, p_screen text, p_subject_ids text[], p_item_count integer, p_search_query text
)
returns void
language plpgsql security definer set search_path = pg_catalog, app, pg_temp as $$
begin
  if p_kind not in ('VIEW', 'DOWNLOAD') then
    raise exception 'invalid kind %', p_kind using errcode = '22023';
  end if;
  if app.current_company_id() is null then
    raise exception 'no request context' using errcode = '42501';
  end if;
  insert into app.access_log (company_id, branch_id, actor_id, impersonator_id, access_type, resource_type, resource_id, request_id,
                              screen, subject_ids, item_count, search_query)
  values (
    app.current_company_id(),
    nullif(current_setting('app.branch_id', true), '')::uuid,
    app.current_actor_id(),
    nullif(current_setting('app.impersonator_id', true), '')::uuid,
    case p_kind when 'VIEW' then 'READ' else 'DOWNLOAD' end,
    'client_screen', null,
    coalesce(app.current_request_id()::text, app.uuidv7()::text),
    p_screen, coalesce(p_subject_ids, '{}'::text[]), p_item_count, p_search_query
  );
end $$;
revoke all on function app.record_client_access(text, text, text[], integer, text) from public;
grant execute on function app.record_client_access(text, text, text[], integer, text) to cobil_app;
