-- PGR8-R3: 그룹웨어 자원 및 필드 보강 마이그레이션

-- 1. board_post: is_pinned, is_global, author_rank
alter table app.board_post
  add column if not exists is_pinned boolean not null default false,
  add column if not exists is_global boolean not null default false,
  add column if not exists author_rank text;

-- 2. helpdesk_ticket: content
alter table app.helpdesk_ticket
  add column if not exists content text;

-- 3. rental_contract: billing_day
alter table app.rental_contract
  add column if not exists billing_day integer check (billing_day is null or (billing_day >= 1 and billing_day <= 31));

-- 4. 게시 후 제목·본문은 불변. 고정·전사 공지 토글은 자원 스키마에서 허용한다.
create function app.guard_board_post_content() returns trigger
language plpgsql set search_path = app, pg_temp as $$
begin
  if old.status <> 'DRAFT' then
    raise exception using errcode = '23514', message = 'BOARD_POST_CONTENT_IMMUTABLE';
  end if;
  return new;
end; $$;
alter function app.guard_board_post_content() owner to cobil_owner;
create trigger guard_board_post_content before update of title, body on app.board_post
  for each row execute function app.guard_board_post_content();

-- 종료 전이와 같은 부모 행 잠금을 획득하여 확인 후 댓글 삽입 사이의 경쟁을 막는다.
create function app.guard_helpdesk_comment_insert() returns trigger
language plpgsql set search_path = app, pg_temp as $$
declare
  ticket app.helpdesk_ticket;
begin
  select * into ticket from app.helpdesk_ticket
    where id = new.ticket_id and company_id = new.company_id for update;
  if not found or ticket.status in ('CLOSED', 'CANCELLED') or ticket.cancelled_at is not null then
    raise exception using errcode = '23514', message = 'HELPDESK_TICKET_NOT_OPEN';
  end if;
  return new;
end; $$;
alter function app.guard_helpdesk_comment_insert() owner to cobil_owner;
create trigger guard_helpdesk_comment_insert before insert on app.helpdesk_comment
  for each row execute function app.guard_helpdesk_comment_insert();

-- 5. system_notice: 회사 전역 시스템 공지 테이블 신설
create table if not exists app.system_notice (
  id uuid primary key default app.uuidv7(),
  company_id uuid not null default app.current_company_id(),
  branch_id uuid,
  tax_unit_id uuid,
  title text not null,
  body text not null,
  starts_at timestamptz not null default clock_timestamp(),
  ends_at timestamptz,
  severity text not null default 'INFO' check(severity in ('INFO','WARN','CRITICAL')),
  status text not null default 'ACTIVE' check(status in ('ACTIVE','INACTIVE','CANCELLED')),
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid,
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid,
  cancelled_at timestamptz,
  cancelled_by uuid,
  cancel_reason text,
  row_version bigint not null default 1,
  unique(company_id, id),
  check(ends_at is null or ends_at >= starts_at)
);

alter table app.system_notice owner to cobil_owner;
grant select, insert, update, delete on app.system_notice to cobil_app;

alter table app.system_notice enable row level security;
alter table app.system_notice force row level security;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'app' and tablename = 'system_notice' and policyname = 'company_branch_scope'
  ) then
    create policy company_branch_scope on app.system_notice
      using (company_id = app.current_company_id())
      with check (company_id = app.current_company_id());
  end if;
end $$;

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'touch_audit' and tgrelid = 'app.system_notice'::regclass
  ) then
    create trigger touch_audit before update on app.system_notice
      for each row execute function app.touch_audit_columns();
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'audit_mutation' and tgrelid = 'app.system_notice'::regclass
  ) then
    create trigger audit_mutation after insert or update or delete on app.system_notice
      for each row execute function app.record_audit_event();
  end if;

  if not exists (
    select 1 from pg_trigger
    where tgname = 'enforce_scope' and tgrelid = 'app.system_notice'::regclass
  ) then
    create trigger enforce_scope before insert on app.system_notice
      for each row execute function app.enforce_scope_company();
  end if;
end $$;
