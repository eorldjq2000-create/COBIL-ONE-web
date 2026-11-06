-- ==============================================================================
-- 0005_hardening2_retention.sql: PGR2C 잔여 보강 및 보존·법적보존·반출·파기
-- ==============================================================================

-- 1. 문서번호 발급 함수 보강: 오버플로우 방어 및 보안 래퍼 next_document_no
create or replace function app.next_document_number(p_company_id uuid, p_tax_unit_id uuid, p_document_type text, p_fiscal_year integer, p_prefix text default '')
returns text language plpgsql volatile as $$
declare
  v_no bigint;
  v_prefix text;
begin
  if p_company_id is null or nullif(btrim(p_document_type), '') is null then
    raise exception '문서번호 범위가 비었습니다';
  end if;
  insert into app.document_sequence(company_id, tax_unit_id, document_type, fiscal_year, prefix, next_value)
  values(p_company_id, p_tax_unit_id, upper(btrim(p_document_type)), p_fiscal_year, coalesce(p_prefix,''), 2)
  on conflict on constraint uq_document_sequence_scope do update
    set next_value = app.document_sequence.next_value + 1, updated_at = clock_timestamp()
  returning next_value - 1, prefix into v_no, v_prefix;
  if v_no > 99999999 then
    raise exception 'document number overflow';
  end if;
  return v_prefix || lpad(v_no::text, 8, '0');
end;
$$;

create or replace function app.next_document_no(p_document_type text, p_tax_unit_id uuid, p_doc_date date)
returns text language plpgsql volatile security definer set search_path = app, pg_temp as $$
declare
  v_company_id uuid;
  v_year integer;
  v_prefix text;
begin
  v_company_id := app.current_company_id();
  if v_company_id is null then
    raise exception '회사 컨텍스트가 비어 있습니다 (begin_request 필수)';
  end if;
  if p_document_type is null or nullif(btrim(p_document_type), '') is null then
    raise exception '문서종류가 비었습니다';
  end if;
  if p_doc_date is null then
    raise exception '문서일자가 비었습니다';
  end if;
  v_year := extract(year from p_doc_date)::int;
  v_prefix := upper(btrim(p_document_type)) || '-' || v_year::text || '-';
  return app.next_document_number(v_company_id, p_tax_unit_id, p_document_type, v_year, v_prefix);
end;
$$;

revoke execute on function app.next_document_number(uuid, uuid, text, integer, text) from cobil_app;
grant execute on function app.next_document_no(text, uuid, date) to cobil_app;


-- 2. 세금계산서 CANCELLED 최종화 및 금액·당사자·스냅샷 불변 가드
create or replace function app.guard_tax_invoice_lifecycle() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    if old.status in ('ISSUED', 'CANCELLED') then
      raise exception '발행(ISSUED) 또는 취소된 세금계산서는 삭제할 수 없습니다 (ID: %)', old.id;
    end if;
    return old;
  end if;

  -- 발행 시점 필수 검사
  if new.status = 'ISSUED' then
    if new.counterparty_biz_reg_no is null or trim(new.counterparty_biz_reg_no) = '' then
      raise exception '세금계산서 발행 시 거래처 사업자등록번호는 필수입니다';
    end if;
    if new.counterparty_company_name is null or trim(new.counterparty_company_name) = '' then
      raise exception '세금계산서 발행 시 거래처 상호는 필수입니다';
    end if;
    if new.counterparty_representative_name is null or trim(new.counterparty_representative_name) = '' then
      raise exception '세금계산서 발행 시 거래처 대표자명은 필수입니다';
    end if;
    if new.supply_amount_krw is null or new.supply_amount_krw <= 0 then
      raise exception '세금계산서 발행 시 공급가액은 0보다 커야 합니다';
    end if;
    if new.legal_snapshot is null or new.legal_snapshot = '{}'::jsonb then
      raise exception '세금계산서 발행 시 법적 스냅샷(legal_snapshot)은 필수입니다';
    end if;
  end if;

  -- 취소된 세금계산서는 어떤 수정도 거부
  if tg_op = 'UPDATE' and old.status = 'CANCELLED' then
    raise exception '취소(CANCELLED)된 세금계산서는 수정할 수 없습니다 (ID: %)', old.id;
  end if;

  -- 발행 후 상태 강등 및 주요 정보 수정 금지 (ISSUED -> CANCELLED 포함 금액·당사자·스냅샷 수정 금지)
  if tg_op = 'UPDATE' and old.status = 'ISSUED' then
    if new.status is distinct from old.status and new.status != 'CANCELLED' then
      raise exception '발행(ISSUED)된 세금계산서는 상태를 강등하거나 임의 변경할 수 없습니다: % -> % (취소는 수정세금계산서 발행 또는 CANCELLED만 허용)', old.status, new.status;
    end if;
    if new.supply_amount_krw is distinct from old.supply_amount_krw
       or new.tax_amount_krw is distinct from old.tax_amount_krw
       or new.supplier_party_id is distinct from old.supplier_party_id
       or new.customer_party_id is distinct from old.customer_party_id
       or new.counterparty_biz_reg_no is distinct from old.counterparty_biz_reg_no
       or new.counterparty_company_name is distinct from old.counterparty_company_name
       or new.counterparty_representative_name is distinct from old.counterparty_representative_name
       or new.legal_snapshot is distinct from old.legal_snapshot then
      raise exception '발행(ISSUED)된 세금계산서의 금액·당사자·스냅샷은 수정할 수 없습니다 (수정은 수정세금계산서 새 행으로 발행하십시오)';
    end if;
  end if;

  return new;
end; $$;


-- 3. 출고 배분 LOT 검증 및 수불 게시 트리거 보강
create or replace function app.process_stock_movement_balance() returns trigger language plpgsql as $$
declare
  v_allow_negative boolean := false;
  v_from_bal record;
  v_to_bal record;
  v_available numeric(20,6);
  v_alloc_count integer;
  v_alloc_sum numeric(20,6);
  v_alloc record;
begin
  if (tg_op = 'INSERT' and new.status = 'POSTED')
     or (tg_op = 'UPDATE' and old.status is distinct from 'POSTED' and new.status = 'POSTED') then

    -- 배분(allocation) 확인
    select count(*), coalesce(sum(quantity), 0)
    into v_alloc_count, v_alloc_sum
    from app.stock_movement_allocation
    where stock_movement_id = new.id;

    if v_alloc_count > 0 then
      if v_alloc_sum <> new.quantity then
        raise exception '수불 배분 수량 합계(%)가 수불 수량(%)과 일치하지 않습니다', v_alloc_sum, new.quantity;
      end if;

      -- allow_negative 설정 확인
      select coalesce(
        (select case
           when jsonb_typeof(value) = 'boolean' then value::text::boolean
           when value ? 'allow_negative_stock' then (value->>'allow_negative_stock')::boolean
           else false end
         from app.company_setting
         where company_id = new.company_id
           and (setting_key = 'allow_negative_stock' or setting_key = 'inventory')
           and effective_from <= clock_timestamp()
           and (effective_to is null or effective_to > clock_timestamp())
           and cancelled_at is null
         order by effective_from desc limit 1),
        false
      ) into v_allow_negative;

      -- 1. 출고 위치 처리: 각 배분별로 (lot_id, serial_id) 정렬 순회 잠금 및 잔액 차감
      if new.from_location_id is not null then
        for v_alloc in
          select lot_id, serial_id, sum(quantity) as quantity
          from app.stock_movement_allocation
          where stock_movement_id = new.id
          group by lot_id, serial_id
          order by lot_id nulls first, serial_id nulls first
        loop
          insert into app.stock_balance (company_id, tax_unit_id, item_id, location_id, lot_id, serial_id, on_hand, reserved, hold)
          values (new.company_id, new.tax_unit_id, new.item_id, new.from_location_id, v_alloc.lot_id, v_alloc.serial_id, 0, 0, 0)
          on conflict (company_id, item_id, location_id, lot_id, serial_id) do nothing;

          select * into v_from_bal
          from app.stock_balance
          where company_id = new.company_id
            and item_id = new.item_id
            and location_id = new.from_location_id
            and lot_id is not distinct from v_alloc.lot_id
            and serial_id is not distinct from v_alloc.serial_id
          for update;

          v_available := (v_from_bal.on_hand - v_alloc.quantity) - v_from_bal.reserved - v_from_bal.hold;

          if v_available < 0 and not v_allow_negative then
            raise exception '음수 재고는 허용되지 않습니다: 품목 %, 위치 %, LOT %, 현재고 %, 출고요청 % (가용량 부족: 잔여 가용량 %)',
              new.item_id, new.from_location_id, v_alloc.lot_id, v_from_bal.on_hand, v_alloc.quantity, (v_from_bal.on_hand - v_from_bal.reserved - v_from_bal.hold);
          end if;

          update app.stock_balance
          set on_hand = on_hand - v_alloc.quantity,
              updated_at = clock_timestamp()
          where id = v_from_bal.id;
        end loop;
      end if;

      -- 2. 입고 위치 처리: 각 배분별로 (lot_id, serial_id) 정렬 순회 잠금 및 잔액 가산
      if new.to_location_id is not null then
        for v_alloc in
          select lot_id, serial_id, sum(quantity) as quantity
          from app.stock_movement_allocation
          where stock_movement_id = new.id
          group by lot_id, serial_id
          order by lot_id nulls first, serial_id nulls first
        loop
          insert into app.stock_balance (company_id, tax_unit_id, item_id, location_id, lot_id, serial_id, on_hand, reserved, hold)
          values (new.company_id, new.tax_unit_id, new.item_id, new.to_location_id, v_alloc.lot_id, v_alloc.serial_id, 0, 0, 0)
          on conflict (company_id, item_id, location_id, lot_id, serial_id) do nothing;

          select * into v_to_bal
          from app.stock_balance
          where company_id = new.company_id
            and item_id = new.item_id
            and location_id = new.to_location_id
            and lot_id is not distinct from v_alloc.lot_id
            and serial_id is not distinct from v_alloc.serial_id
          for update;

          update app.stock_balance
          set on_hand = on_hand + v_alloc.quantity,
              updated_at = clock_timestamp()
          where id = v_to_bal.id;
        end loop;
      end if;

    else
      -- allocation이 없는 경우: 기존 동작 그대로
      if new.from_location_id is not null then
        insert into app.stock_balance (company_id, tax_unit_id, item_id, location_id, lot_id, serial_id, on_hand, reserved, hold)
        values (new.company_id, new.tax_unit_id, new.item_id, new.from_location_id, new.lot_id, new.serial_id, 0, 0, 0)
        on conflict (company_id, item_id, location_id, lot_id, serial_id) do nothing;

        select * into v_from_bal
        from app.stock_balance
        where company_id = new.company_id
          and item_id = new.item_id
          and location_id = new.from_location_id
          and lot_id is not distinct from new.lot_id
          and serial_id is not distinct from new.serial_id
        for update;

        v_available := (v_from_bal.on_hand - new.quantity) - v_from_bal.reserved - v_from_bal.hold;

        if v_available < 0 then
          select coalesce(
            (select case
               when jsonb_typeof(value) = 'boolean' then value::text::boolean
               when value ? 'allow_negative_stock' then (value->>'allow_negative_stock')::boolean
               else false end
             from app.company_setting
             where company_id = new.company_id
               and (setting_key = 'allow_negative_stock' or setting_key = 'inventory')
               and effective_from <= clock_timestamp()
               and (effective_to is null or effective_to > clock_timestamp())
               and cancelled_at is null
             order by effective_from desc limit 1),
            false
          ) into v_allow_negative;

          if not v_allow_negative then
            raise exception '음수 재고는 허용되지 않습니다: 품목 %, 위치 %, LOT %, 현재고 %, 출고요청 % (가용량 부족: 잔여 가용량 %)',
              new.item_id, new.from_location_id, new.lot_id, v_from_bal.on_hand, new.quantity, (v_from_bal.on_hand - v_from_bal.reserved - v_from_bal.hold);
          end if;
        end if;

        update app.stock_balance
        set on_hand = on_hand - new.quantity,
            updated_at = clock_timestamp()
        where id = v_from_bal.id;
      end if;

      if new.to_location_id is not null then
        insert into app.stock_balance (company_id, tax_unit_id, item_id, location_id, lot_id, serial_id, on_hand, reserved, hold)
        values (new.company_id, new.tax_unit_id, new.item_id, new.to_location_id, new.lot_id, new.serial_id, 0, 0, 0)
        on conflict (company_id, item_id, location_id, lot_id, serial_id) do nothing;

        select * into v_to_bal
        from app.stock_balance
        where company_id = new.company_id
          and item_id = new.item_id
          and location_id = new.to_location_id
          and lot_id is not distinct from new.lot_id
          and serial_id is not distinct from new.serial_id
        for update;

        update app.stock_balance
        set on_hand = on_hand + new.quantity,
            updated_at = clock_timestamp()
        where id = v_to_bal.id;
      end if;
    end if;

  end if;

  return new;
end; $$;

-- 4. 게시 뒤 배분 변경 차단 트리거
create or replace function app.guard_stock_movement_allocation() returns trigger language plpgsql as $$
declare
  v_move_id uuid;
  v_status text;
begin
  if tg_op = 'DELETE' then
    v_move_id := old.stock_movement_id;
  else
    v_move_id := new.stock_movement_id;
  end if;

  select status into v_status
  from app.stock_movement
  where id = v_move_id;

  if v_status = 'POSTED' then
    raise exception '확정(POSTED)된 수불의 배분(allocation)은 추가, 수정 또는 삭제할 수 없습니다 (수불 ID: %)', v_move_id;
  end if;

  if tg_op = 'DELETE' then
    return old;
  else
    return new;
  end if;
end; $$;

drop trigger if exists trg_guard_stock_movement_allocation on app.stock_movement_allocation;
create trigger trg_guard_stock_movement_allocation
  before insert or update or delete on app.stock_movement_allocation
  for each row execute function app.guard_stock_movement_allocation();


-- 5. 보존 정책 시드 함수
create or replace function app.seed_retention_defaults(p_company_id uuid)
returns void language plpgsql volatile security definer set search_path = app, pg_temp as $$
declare
  v_created_date date;
begin
  if p_company_id is null then
    raise exception 'company_id가 비어 있습니다';
  end if;

  select coalesce(created_at::date, current_date)
  into v_created_date
  from app.company
  where id = p_company_id;

  if v_created_date is null then
    v_created_date := current_date;
  end if;

  insert into app.retention_policy (
    company_id, data_class, retention_months, trigger_event, legal_basis, requires_expert_confirmation, valid_from
  ) values
    (p_company_id, 'journal_voucher', 60, 'filing_deadline', '국세기본법 §85의3', true, v_created_date),
    (p_company_id, 'commercial_ledger', 120, 'ledger_closed', '상법 §33', false, v_created_date),
    (p_company_id, 'labor_record', 36, 'employment_ended', '근로기준법 §42', false, v_created_date),
    (p_company_id, 'access_log', 24, 'logged_at', '개인정보 안전성 확보조치 기준 §8', false, v_created_date),
    (p_company_id, 'payroll_record', null, 'wage_ledger_closed', '근로기준법 §42', true, v_created_date)
  on conflict (company_id, data_class, valid_from) do nothing;
end;
$$;

grant execute on function app.seed_retention_defaults(uuid) to cobil_app;


-- 6. file_object data_class 열 추가
alter table app.file_object add column if not exists data_class text;
