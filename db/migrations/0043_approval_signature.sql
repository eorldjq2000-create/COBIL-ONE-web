-- 0043_approval_signature.sql
-- PGR35-SIG: 결재 서명 증거 (approval_action 에 서명 파일 id, sha256, 서명 시점 원문 버전 보관)

alter table app.approval_action
  add column if not exists signature_file_id uuid,
  add column if not exists signature_sha256 bytea,
  add column if not exists signed_document_version integer;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'chk_approval_action_signature'
      and conrelid = 'app.approval_action'::regclass
  ) then
    alter table app.approval_action
      add constraint chk_approval_action_signature
      check (
        (signature_file_id is null) = (signature_sha256 is null)
        and (signature_file_id is null) = (signed_document_version is null)
      );
  end if;
end $$;

create unique index if not exists uq_approval_action_signature_file
  on app.approval_action (company_id, signature_file_id)
  where signature_file_id is not null;
