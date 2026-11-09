-- 0036_w4_finance.sql: 역분개 UNIQUE 및 회계기간 경합·보호 보강

-- 1. 역분개 중복 방지 부분 고유 인덱스 (동일 원본 전표에 대해 중복 역분개 0 보장)
CREATE UNIQUE INDEX IF NOT EXISTS uq_journal_entry_company_reversal
  ON app.journal_entry (company_id, reversal_of_id)
  WHERE reversal_of_id IS NOT NULL AND cancelled_at IS NULL;

-- 2. 회계기간 범위 조회 및 경합 방지 인덱스
CREATE INDEX IF NOT EXISTS idx_accounting_period_dates
  ON app.accounting_period (company_id, starts_on, ends_on)
  WHERE cancelled_at IS NULL;

-- 3. 전표 및 전표행 회계기간·회계연도 검증 트리거 함수 보강 (이전/새 날짜 양방향 검사 및 연도 OPEN 검사)
CREATE OR REPLACE FUNCTION app.guard_open_accounting_period() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  v_company uuid;
  v_date date;
  v_old_date date;
BEGIN
  IF TG_TABLE_NAME = 'journal_entry' THEN
    v_company := coalesce(NEW.company_id, OLD.company_id);
    v_date := NEW.posting_date;
    v_old_date := CASE WHEN TG_OP = 'UPDATE' THEN OLD.posting_date ELSE NULL END;
  ELSE
    SELECT j.company_id, j.posting_date INTO v_company, v_date
    FROM app.journal_entry j
    WHERE j.id = coalesce(NEW.journal_entry_id, OLD.journal_entry_id);
    v_old_date := NULL;
  END IF;

  -- 새 posting_date가 속한 회계기간 및 회계연도가 OPEN인지 검사
  IF NOT EXISTS (
    SELECT 1 FROM app.accounting_period p
    JOIN app.fiscal_year f ON f.company_id = p.company_id AND f.id = p.fiscal_year_id
    WHERE p.company_id = v_company
      AND v_date BETWEEN p.starts_on AND p.ends_on
      AND v_date BETWEEN f.starts_on AND f.ends_on
      AND p.status = 'OPEN'
      AND f.status = 'OPEN'
      AND p.cancelled_at IS NULL
      AND f.cancelled_at IS NULL
  ) THEN
    RAISE EXCEPTION '회계기간 또는 회계연도가 닫혔거나 정의되지 않았습니다: %', v_date;
  END IF;

  -- UPDATE인 경우 이전 posting_date의 회계기간 및 회계연도도 닫혀있지 않은지 검사 (마감월 전표의 일자 변경 우회 방지)
  IF v_old_date IS NOT NULL AND v_old_date <> v_date THEN
    IF NOT EXISTS (
      SELECT 1 FROM app.accounting_period p
      JOIN app.fiscal_year f ON f.company_id = p.company_id AND f.id = p.fiscal_year_id
      WHERE p.company_id = v_company
        AND v_old_date BETWEEN p.starts_on AND p.ends_on
        AND v_old_date BETWEEN f.starts_on AND f.ends_on
        AND p.status = 'OPEN'
        AND f.status = 'OPEN'
        AND p.cancelled_at IS NULL
        AND f.cancelled_at IS NULL
    ) THEN
      RAISE EXCEPTION '기존 회계기간 또는 회계연도가 닫혀 있어 일자를 변경할 수 없습니다: %', v_old_date;
    END IF;
  END IF;

  RETURN coalesce(NEW, OLD);
END; $$;
