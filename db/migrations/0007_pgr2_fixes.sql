-- PGR2F: 기존 마이그레이션 체크섬을 유지하면서 재검증 및 배분 가드를 보정한다.

create or replace function app.guard_import_job_lifecycle() returns trigger language plpgsql as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if old.status = 'UPLOADED' and new.status != 'MAPPED' then
      raise exception 'UPLOADED 상태에서는 MAPPED로만 전이할 수 있습니다: % -> %', old.status, new.status;
    elsif old.status = 'MAPPED' and new.status != 'VALIDATING' then
      raise exception 'MAPPED 상태에서는 VALIDATING으로만 전이할 수 있습니다: % -> %', old.status, new.status;
    elsif old.status = 'VALIDATING' and new.status not in ('PREVIEW_READY', 'FAILED', 'PARTIAL') then
      raise exception 'VALIDATING 상태에서는 PREVIEW_READY, FAILED, PARTIAL로만 전이할 수 있습니다: % -> %', old.status, new.status;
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

create or replace function app.guard_stock_movement_allocation() returns trigger language plpgsql as $$
declare
  v_move_ids uuid[];
  v_move record;
begin
  if tg_op = 'DELETE' then
    v_move_ids := array[old.stock_movement_id];
  elsif tg_op = 'UPDATE' then
    v_move_ids := array[old.stock_movement_id, new.stock_movement_id];
  else
    v_move_ids := array[new.stock_movement_id];
  end if;

  -- 게시와 배분 변경을 직렬화하고, 부모가 둘이면 동일한 ID 순서로 잠근다.
  for v_move in
    select id, status
    from app.stock_movement
    where id = any(v_move_ids)
    order by id
    for update
  loop
    if v_move.status = 'POSTED' then
      raise exception '확정(POSTED)된 수불의 배분(allocation)은 추가, 수정 또는 삭제할 수 없습니다 (수불 ID: %)', v_move.id;
    end if;
  end loop;

  if tg_op = 'DELETE' then
    return old;
  else
    return new;
  end if;
end;
$$;
