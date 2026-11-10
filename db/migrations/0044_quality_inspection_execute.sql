-- 0044_quality_inspection_execute.sql
-- PGR38-QS: 품질 검사 실행 결과 및 감사 정보 (defect_count, notes, inspected_at, inspected_by)

alter table app.quality_inspection
  add column if not exists defect_count integer check(defect_count >= 0),
  add column if not exists notes text,
  add column if not exists inspected_at timestamptz,
  add column if not exists inspected_by uuid;
