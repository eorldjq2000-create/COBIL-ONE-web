-- ==============================================================================
-- 0004_import_engine.sql: 범용 타 ERP 가져오기 엔진 상태 전이 가드 및 무결성 보강
-- ==============================================================================

-- 1. import_row 상태 전이 가드 트리거
create or replace function app.guard_import_row_lifecycle() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' then
    -- IMPORTED 행의 normalized_data 및 target_id 수정 금지
    if old.status = 'IMPORTED' then
      if new.normalized_data is distinct from old.normalized_data or new.target_id is distinct from old.target_id then
        raise exception 'IMPORTED 행의 normalized_data 및 target_id는 수정할 수 없습니다 (ID: %)', old.id;
      end if;
    end if;

    if new.status is distinct from old.status then
      if old.status = 'PENDING' and new.status not in ('VALID', 'FAILED') then
        raise exception 'PENDING 상태에서는 VALID 또는 FAILED로만 전이할 수 있습니다: % -> %', old.status, new.status;
      elsif old.status = 'VALID' and new.status not in ('IMPORTED', 'FAILED', 'VALID') then
        raise exception 'VALID 상태에서는 IMPORTED, FAILED, VALID로만 전이할 수 있습니다: % -> %', old.status, new.status;
      elsif old.status = 'FAILED' and new.status not in ('VALID', 'FAILED') then
        raise exception 'FAILED 상태에서는 VALID 또는 FAILED로만 전이할 수 있습니다: % -> %', old.status, new.status;
      elsif old.status = 'IMPORTED' and new.status != 'ROLLED_BACK' then
        raise exception 'IMPORTED 상태에서는 ROLLED_BACK으로만 전이할 수 있습니다: % -> %', old.status, new.status;
      elsif old.status = 'ROLLED_BACK' then
        raise exception 'ROLLED_BACK은 최종 상태이며 변경할 수 없습니다: % -> %', old.status, new.status;
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_import_row on app.import_row;
create trigger guard_import_row
  before update on app.import_row
  for each row execute function app.guard_import_row_lifecycle();

-- 2. import_job 상태 전이 가드 트리거
create or replace function app.guard_import_job_lifecycle() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if old.status = 'UPLOADED' and new.status != 'MAPPED' then
      raise exception 'UPLOADED 상태에서는 MAPPED로만 전이할 수 있습니다: % -> %', old.status, new.status;
    elsif old.status = 'MAPPED' and new.status != 'VALIDATING' then
      raise exception 'MAPPED 상태에서는 VALIDATING으로만 전이할 수 있습니다: % -> %', old.status, new.status;
    elsif old.status = 'VALIDATING' and new.status not in ('PREVIEW_READY', 'FAILED') then
      raise exception 'VALIDATING 상태에서는 PREVIEW_READY 또는 FAILED로만 전이할 수 있습니다: % -> %', old.status, new.status;
    elsif old.status = 'PREVIEW_READY' and new.status not in ('IMPORTING', 'MAPPED') then
      raise exception 'PREVIEW_READY 상태에서는 IMPORTING 또는 MAPPED로만 전이할 수 있습니다: % -> %', old.status, new.status;
    elsif old.status = 'IMPORTING' and new.status not in ('PARTIAL', 'COMPLETED', 'FAILED') then
      raise exception 'IMPORTING 상태에서는 PARTIAL, COMPLETED, FAILED로만 전이할 수 있습니다: % -> %', old.status, new.status;
    elsif old.status = 'PARTIAL' and new.status not in ('IMPORTING', 'VALIDATING', 'ROLLED_BACK') then
      raise exception 'PARTIAL 상태에서는 IMPORTING, VALIDATING, ROLLED_BACK으로만 전이할 수 있습니다: % -> %', old.status, new.status;
    elsif old.status = 'COMPLETED' and new.status != 'ROLLED_BACK' then
      raise exception 'COMPLETED 상태에서는 ROLLED_BACK으로만 전이할 수 있습니다: % -> %', old.status, new.status;
    elsif old.status = 'FAILED' and new.status != 'MAPPED' then
      raise exception 'FAILED 상태에서는 MAPPED로만 전이할 수 있습니다: % -> %', old.status, new.status;
    elsif old.status = 'ROLLED_BACK' then
      raise exception 'ROLLED_BACK은 최종 상태이며 변경할 수 없습니다: % -> %', old.status, new.status;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists guard_import_job on app.import_job;
create trigger guard_import_job
  before update on app.import_job
  for each row execute function app.guard_import_job_lifecycle();

-- 3. source_key 유일 제약 교체 (where source_key is not null 부분 고유 인덱스)
alter table app.import_row drop constraint if exists import_row_company_id_import_job_id_source_key_key;
create unique index if not exists uq_import_row_source_key on app.import_row(company_id, import_job_id, source_key) where source_key is not null;

-- 4. cobil_app 권한 통제 (명시적 REVOKE 및 허용 GRANT)
revoke delete, truncate on app.import_preset from cobil_app;
revoke delete, truncate on app.import_job from cobil_app;
revoke delete, truncate on app.import_row from cobil_app;
revoke delete, truncate on app.import_reconciliation from cobil_app;
revoke delete, truncate on app.import_rollback from cobil_app;

grant select, insert, update on app.import_preset to cobil_app;
grant select, insert, update on app.import_job to cobil_app;
grant select, insert, update on app.import_row to cobil_app;
grant select, insert, update on app.import_reconciliation to cobil_app;
grant select, insert, update on app.import_rollback to cobil_app;

grant select, insert, update, delete on app.import_mapping to cobil_app;

-- 5. 참조 무결성 외래키 보강
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'fk_sales_order_party') then
    alter table app.sales_order add constraint fk_sales_order_party foreign key (company_id, party_id) references app.party(company_id, id);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'fk_sales_order_line_item') then
    alter table app.sales_order_line add constraint fk_sales_order_line_item foreign key (company_id, item_id) references app.item(company_id, id);
  end if;
end $$;

-- 6. 외래키 역참조 건수 집계 함수 (SECURITY DEFINER)
create or replace function app.count_references(p_table regclass, p_company_id uuid, p_id uuid)
returns bigint
language plpgsql
security definer
as $$
declare
  r record;
  v_total bigint := 0;
  v_count bigint;
  v_sql text;
  v_child_col text;
  v_has_company boolean;
  i int;
begin
  for r in
    select
      c.conrelid,
      n.nspname as schema_name,
      cls.relname as table_name,
      c.conkey,
      c.confkey
    from pg_constraint c
    join pg_class cls on cls.oid = c.conrelid
    join pg_namespace n on n.oid = cls.relnamespace
    where c.contype = 'f'
      and c.confrelid = p_table
  loop
    v_child_col := null;
    for i in 1 .. coalesce(array_length(r.confkey, 1), 0) loop
      if exists (
        select 1 from pg_attribute a
        where a.attrelid = p_table
          and a.attnum = r.confkey[i]
          and a.attname = 'id'
      ) then
        select a.attname into v_child_col
        from pg_attribute a
        where a.attrelid = r.conrelid
          and a.attnum = r.conkey[i];
        exit;
      end if;
    end loop;

    if v_child_col is not null then
      select exists (
        select 1 from pg_attribute a
        where a.attrelid = r.conrelid
          and a.attname = 'company_id'
          and not a.attisdropped
      ) into v_has_company;

      if v_has_company then
        v_sql := format('select count(*) from %I.%I where %I = $1 and company_id = $2',
                        r.schema_name, r.table_name, v_child_col);
        execute v_sql into v_count using p_id, p_company_id;
      else
        v_sql := format('select count(*) from %I.%I where %I = $1',
                        r.schema_name, r.table_name, v_child_col);
        execute v_sql into v_count using p_id;
      end if;

      v_total := v_total + coalesce(v_count, 0);
    end if;
  end loop;

  return v_total;
end;
$$;

grant execute on function app.count_references(regclass, uuid, uuid) to cobil_app;
