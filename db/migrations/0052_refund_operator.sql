-- 0052_refund_operator.sql: 운영자 전액 환불 및 대사
ALTER TABLE app.refund ADD CONSTRAINT refund_status_check
  CHECK (status IN ('PENDING', 'PG_REQUESTED', 'COMPLETED', 'FAILED'));

ALTER TABLE app.refund
  ADD COLUMN requested_by uuid REFERENCES app.platform_operator(id),
  ADD COLUMN completed_at timestamptz,
  ADD COLUMN failure_reason text CHECK (failure_reason IS NULL OR length(failure_reason) <= 200);

CREATE INDEX refund_requested_by_idx ON app.refund(requested_by);

CREATE UNIQUE INDEX refund_active_per_payment ON app.refund(company_id, payment_id)
  WHERE status IN ('PENDING', 'PG_REQUESTED', 'COMPLETED');

-- 1. 환불 시작 (운영자 검사 + 결제 잠금 + refund INSERT + 감사 기록)
CREATE OR REPLACE FUNCTION app.operator_refund_begin(
  p_operator_id uuid,
  p_payment_id uuid,
  p_reason text
) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  v_company_id uuid;
  v_amount_krw bigint;
  v_provider_payment_id text;
  v_payment_status text;
  v_refund_id uuid;
BEGIN
  IF p_operator_id IS NULL OR NOT EXISTS (
    SELECT 1 FROM app.platform_operator WHERE id = p_operator_id AND status = 'ACTIVE'
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'OPERATOR_INACTIVE';
  END IF;

  IF p_reason IS NULL OR btrim(p_reason) = '' OR length(p_reason) > 200 THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_REQUEST';
  END IF;

  SELECT company_id, amount_krw, provider_payment_id, status
  INTO v_company_id, v_amount_krw, v_provider_payment_id, v_payment_status
  FROM app.payment
  WHERE id = p_payment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'PAYMENT_NOT_FOUND';
  END IF;

  IF EXISTS (
    SELECT 1 FROM app.refund
    WHERE payment_id = p_payment_id AND status IN ('PENDING', 'PG_REQUESTED')
  ) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'REFUND_IN_PROGRESS';
  END IF;

  IF v_payment_status <> 'PAID' THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'PAYMENT_NOT_REFUNDABLE';
  END IF;

  v_refund_id := gen_random_uuid();
  INSERT INTO app.refund (
    id, company_id, payment_id, amount_krw, reason, status, requested_by
  ) VALUES (
    v_refund_id, v_company_id, p_payment_id, v_amount_krw, btrim(p_reason), 'PG_REQUESTED', p_operator_id
  );

  IF NOT app.record_operator_audit(p_operator_id, v_company_id, 'REFUND_REQUEST', true) THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'AUDIT_UNAVAILABLE';
  END IF;

  RETURN jsonb_build_object(
    'refundId', v_refund_id,
    'providerPaymentId', v_provider_payment_id,
    'companyId', v_company_id
  );
END;
$$;

-- 2. 환불 마무리 (PG 응답 결과 반영, 운영자/감사 검사 없음)
CREATE OR REPLACE FUNCTION app.operator_refund_finish(
  p_refund_id uuid,
  p_outcome text,
  p_provider_refund_id text,
  p_failure_reason text
) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp AS $$
DECLARE
  v_company_id uuid;
  v_payment_id uuid;
  v_amount_krw bigint;
  v_refund_status text;
  v_invoice_id uuid;
BEGIN
  IF p_outcome NOT IN ('SUCCEEDED', 'REJECTED', 'STUCK') THEN
    RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'INVALID_REQUEST';
  END IF;

  SELECT company_id, payment_id, amount_krw, status
  INTO v_company_id, v_payment_id, v_amount_krw, v_refund_status
  FROM app.refund
  WHERE id = p_refund_id
  FOR UPDATE;

  IF NOT FOUND OR v_refund_status <> 'PG_REQUESTED' THEN
    RETURN 'NOOP';
  END IF;

  IF p_outcome = 'SUCCEEDED' THEN
    UPDATE app.refund
    SET status = 'COMPLETED',
        provider_refund_id = coalesce(p_provider_refund_id, provider_refund_id),
        completed_at = clock_timestamp(),
        updated_at = clock_timestamp()
    WHERE id = p_refund_id;

    UPDATE app.payment
    SET status = 'REFUNDED', updated_at = clock_timestamp()
    WHERE id = v_payment_id AND status = 'PAID';

    SELECT subscription_invoice_id INTO v_invoice_id
    FROM app.payment WHERE id = v_payment_id;

    IF v_invoice_id IS NOT NULL THEN
      UPDATE app.subscription_invoice
      SET status = 'VOID', updated_at = clock_timestamp()
      WHERE id = v_invoice_id AND company_id = v_company_id;

      UPDATE app.subscription
      SET status = 'CANCELLED', updated_at = clock_timestamp()
      WHERE company_id = v_company_id AND id = (
        SELECT subscription_id FROM app.subscription_invoice
        WHERE id = v_invoice_id AND company_id = v_company_id
      );
    END IF;

    INSERT INTO app.outbox_event (
      id, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload
    ) VALUES (
      app.uuidv7(), v_company_id, 'payment_refunded', 'payment', v_payment_id,
      'payment_refunded:' || p_refund_id::text,
      jsonb_build_object('refundId', p_refund_id, 'paymentId', v_payment_id, 'amountKrw', v_amount_krw)
    ) ON CONFLICT (company_id, topic, dedupe_key) DO NOTHING;

    RETURN 'COMPLETED';
  ELSIF p_outcome = 'REJECTED' THEN
    UPDATE app.refund
    SET status = 'FAILED',
        failure_reason = left(coalesce(p_failure_reason, 'REJECTED'), 200),
        updated_at = clock_timestamp()
    WHERE id = p_refund_id;

    RETURN 'FAILED';
  ELSE
    -- STUCK
    INSERT INTO app.outbox_event (
      id, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload
    ) VALUES (
      app.uuidv7(), v_company_id, 'refund_stuck', 'refund', p_refund_id,
      'refund_stuck:' || p_refund_id::text,
      jsonb_build_object('refundId', p_refund_id, 'paymentId', v_payment_id, 'reason', p_failure_reason)
    ) ON CONFLICT (company_id, topic, dedupe_key) DO NOTHING;

    RETURN 'STUCK';
  END IF;
END;
$$;

-- 3. 멈춘 환불 목록 조회
CREATE OR REPLACE FUNCTION app.operator_refund_stuck(
  p_min_age interval,
  p_limit int
) RETURNS TABLE(refund_id uuid, provider_payment_id text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp AS $$
  SELECT r.id AS refund_id, p.provider_payment_id, r.created_at
  FROM app.refund r
  JOIN app.payment p ON p.id = r.payment_id
  WHERE r.status = 'PG_REQUESTED'
    AND r.created_at <= clock_timestamp() - p_min_age
  ORDER BY r.created_at ASC
  LIMIT least(p_limit, 100);
$$;

REVOKE ALL ON FUNCTION app.operator_refund_begin(uuid, uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.operator_refund_begin(uuid, uuid, text) TO cobil_admin;

REVOKE ALL ON FUNCTION app.operator_refund_finish(uuid, text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.operator_refund_finish(uuid, text, text, text) TO cobil_admin;

REVOKE ALL ON FUNCTION app.operator_refund_stuck(interval, int) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.operator_refund_stuck(interval, int) TO cobil_admin;
