-- Keep legacy sessions nullable; new intents require all three owner fields.
alter table app.file_upload_session
  add column owner_type text,
  add column owner_id uuid,
  add column purpose text,
  add constraint file_upload_session_owner_complete check (
    (owner_type is null and owner_id is null and purpose is null) or
    (owner_type is not null and length(btrim(owner_type)) > 0 and
     owner_id is not null and purpose is not null and length(btrim(purpose)) > 0)
  );

create index file_upload_session_token_lookup on app.file_upload_session(upload_token_hash);

-- A bearer capability must resolve its scope before tenant RLS can be entered.
-- Return only the context belonging to an exact 32-byte digest, never raw tokens.
create function app.resolve_file_upload_context(p_token_hash bytea)
returns table(company_id uuid, branch_id uuid, user_id uuid, file_object_id uuid)
language sql stable strict security definer
set search_path = pg_catalog, app, pg_temp as $$
  select s.company_id, s.branch_id, s.created_by, s.file_object_id
  from app.file_upload_session s
  join app.file_object f on f.company_id = s.company_id and f.id = s.file_object_id
  where octet_length(p_token_hash) = 32 and s.upload_token_hash = p_token_hash
  limit 2
$$;

revoke all on function app.resolve_file_upload_context(bytea) from public;
grant execute on function app.resolve_file_upload_context(bytea) to cobil_app;
