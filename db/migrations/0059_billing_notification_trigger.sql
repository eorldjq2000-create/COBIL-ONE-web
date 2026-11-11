-- 0059_billing_notification_trigger.sql: 결제 실패·갱신 가격 인상·환불 완료 알림함 트리거

CREATE OR REPLACE FUNCTION app.notify_billing_event()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = app, pg_temp
AS $$
DECLARE
  v_title text;
  v_body text;
  v_priority text;
BEGIN
  IF NEW.topic = 'payment_failed' THEN
    v_title := '결제에 실패했습니다';
    v_body := '카드 결제가 완료되지 않았습니다. 결제 화면에서 결제 수단을 확인해 주세요.';
    v_priority := 'HIGH';
  ELSIF NEW.topic = 'renewal_price_increase' THEN
    v_title := '요금이 올라 자동결제를 멈췄습니다';
    v_body := '다음 결제 금액이 ' || to_char((NEW.payload->>'previousKrw')::numeric, 'FM999,999,999,999') || '원에서 ' || to_char((NEW.payload->>'newKrw')::numeric, 'FM999,999,999,999') || '원으로 올라 자동결제를 하지 않았습니다. 결제 화면에서 확인해 주세요.';
    v_priority := 'HIGH';
  ELSIF NEW.topic = 'payment_refunded' THEN
    v_title := '환불이 완료되었습니다';
    v_body := to_char((NEW.payload->>'amountKrw')::numeric, 'FM999,999,999,999') || '원이 환불되었습니다. 카드사에 따라 3~7영업일 걸릴 수 있습니다.';
    v_priority := 'NORMAL';
  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO app.notification_inbox (
    company_id,
    recipient_member_id,
    title,
    body,
    action_url,
    notification_type,
    priority
  )
  SELECT DISTINCT
    NEW.company_id,
    g.member_id,
    v_title,
    v_body,
    '/billing',
    'BILLING',
    v_priority
  FROM app.permission_grant g
  JOIN app.member m
    ON m.id = g.member_id
   AND m.company_id = g.company_id
   AND m.status = 'ACTIVE'
   AND m.cancelled_at IS NULL
  WHERE g.company_id = NEW.company_id
    AND g.resource_type = 'payment'
    AND g.action IN ('create','update')
    AND g.scope_type = 'COMPANY'
    AND g.cancelled_at IS NULL
    AND g.valid_from <= clock_timestamp()
    AND (g.valid_to IS NULL OR g.valid_to > clock_timestamp());

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS outbox_billing_notify ON app.outbox_event;
CREATE TRIGGER outbox_billing_notify
  AFTER INSERT ON app.outbox_event
  FOR EACH ROW
  WHEN (NEW.topic IN ('payment_failed','renewal_price_increase','payment_refunded'))
  EXECUTE FUNCTION app.notify_billing_event();
