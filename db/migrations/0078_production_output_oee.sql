-- 0078_production_output_oee.sql: 생산 산출에 OEE(설비·공정·생산시각) 선택 열 추가
ALTER TABLE app.production_output
  ADD COLUMN IF NOT EXISTS equipment_id uuid,
  ADD COLUMN IF NOT EXISTS routing_operation_id uuid,
  ADD COLUMN IF NOT EXISTS produced_at timestamptz;
