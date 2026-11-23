-- PGR182: sample_request 상태 CHECK 제약에 RETURNED(회수) 추가
DO $$
DECLARE
  v_con text;
BEGIN
  FOR v_con IN
    SELECT con.conname
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
    WHERE nsp.nspname = 'app'
      AND rel.relname = 'sample_request'
      AND con.contype = 'c'
      AND pg_get_constraintdef(con.oid) LIKE '%status%'
  LOOP
    EXECUTE format('ALTER TABLE app.sample_request DROP CONSTRAINT %I', v_con);
  END LOOP;
END $$;

ALTER TABLE app.sample_request
  ADD CONSTRAINT sample_request_status_check
  CHECK (status IN ('DRAFT', 'REQUESTED', 'SHIPPED', 'RETURNED', 'CLOSED', 'CANCELLED'));
