---
intent: "PGR67-BILLNOTI: 결제 실패·자동결제 가격 인상 중단·환불 완료를 고객 알림함에 넣는다(지금은 outbox 에 쌓이기만 하고 아무도 못 본다)"
risk: medium
bundle: "결제 트랜잭션에 DB 트리거를 거는 변경이라 단독 검수 필요, 함께 묶을 계약은 모두 사장님 결정 대기(PGR65·토큰 구매)"
owns:
  - db/migrations/0059_billing_notification_trigger.sql
  - src/server/groupware/w4/notifications.ts
  - tests/pg/pgr67_billing_notify.test.ts
  - REPORT_PGR67-BILLNOTI.md
owns_source: "클로드 조사: outbox 쓰는 곳 effects.ts:95(payment_failed), renewal.ts:76(renewal_price_increase, ON CONFLICT DO NOTHING), 0052_refund_operator.sql:136-142(payment_refunded, SECURITY DEFINER 함수 안). notification_inbox 에 쓰는 코드는 src 전체에 없다(grep notification_inbox src/server). 알림 링크 허용 목록 notifications.ts:66-77. 트리거 하나로 세 곳을 덮으므로 TS 결제 코드는 안 바꾼다. 기존 수정 1개 + 새 파일 3개."
tests_checked: "결제·환불·갱신 시험 tests/pg/w4_bs1_payment.test.ts, w4_bs1_webhook.test.ts, w4_bs2_refund.test.ts, w4_bs2_refund_fix.test.ts, w4_bs2_refund_reconcile.test.ts, w4_bs2_autopay_renewal.test.ts, w4_bs2_reconcile.test.ts 는 outbox 행 수를 단언할 수 있어 verify 에 넣었고 수정 금지. 알림 링크 검사는 tests/pg/w4_g_helpdesk.test.ts 가 쓰므로 verify 포함, 수정 금지."
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr67_billing_notify.test.ts tests/pg/w4_bs1_payment.test.ts tests/pg/w4_bs1_webhook.test.ts tests/pg/w4_bs2_refund.test.ts tests/pg/w4_bs2_refund_fix.test.ts tests/pg/w4_bs2_refund_reconcile.test.ts tests/pg/w4_bs2_autopay_renewal.test.ts tests/pg/w4_bs2_reconcile.test.ts tests/pg/w4_g_helpdesk.test.ts && node scripts/harness/line-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR67-BILLNOTI 결제 알림을 고객 알림함으로

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- 이벤트는 `app.outbox_event`(`db/migrations/0001_init.sql:1487-1502`, 칸 company_id·topic·aggregate_id·dedupe_key·payload jsonb, UNIQUE(company_id, topic, dedupe_key))에 쌓인다. 세 곳:
  - `src/server/billing/payments/effects.ts:94-103` topic `payment_failed`, payload `{ payment_id, reason }`.
  - `src/server/billing/autopay/renewal.ts:75-80` topic `renewal_price_increase`, payload `{ subscriptionId, previousKrw, newKrw }`(숫자 문자열), `ON CONFLICT DO NOTHING` — 가격이 오른 채로 두면 크론이 매일 같은 행을 다시 넣으려 한다.
  - `db/migrations/0052_refund_operator.sql:136-142` topic `payment_refunded`, payload `{ refundId, paymentId, amountKrw }`, SECURITY DEFINER 함수 안, `ON CONFLICT DO NOTHING`.
- 알림함 `app.notification_inbox`(`0001_init.sql:2487-2499`): recipient_member_id, title, body, action_url, notification_type(기본 'SYSTEM', CHECK 없음), priority(LOW·NORMAL·HIGH·URGENT). company_id 는 `_record_template`(:124-138). RLS 는 `company_id = app.current_company_id() and (branch_id is null or ...)`(:3890-3893) — branch_id 를 비워 넣으면 통과한다.
- 결제 권한자 = `app.permission_grant`(:193-204)에서 `resource_type = 'payment'`, `action IN ('create','update')`, `scope_type = 'COMPANY'`, `valid_from <= now`, `valid_to IS NULL OR valid_to > now`, `cancelled_at IS NULL` 인 member_id. `tests/pg/fixtures/bs1_payment_fixture.ts:49-58` grantPayment 가 이렇게 넣는다. `app.member`(:163-170) status 'ACTIVE' 만.
- outbox 를 소비해 알림함에 넣는 코드는 v2 에 없다(`grep -rn notification_inbox src/server` 는 조회·읽음뿐). 그래서 **AFTER INSERT 트리거**로 넣는다: `ON CONFLICT DO NOTHING` 으로 건너뛴 행에는 INSERT 트리거가 돌지 않아 중복 알림이 생기지 않고, TS·SQL 세 곳을 한 번에 덮는다.
- 알림 읽기 `src/server/groupware/w4/notifications.ts:66-77` ALLOWED_PREFIXES 에 `/billing` 이 없어서 결제 알림 링크를 읽으면 400 '허용되지 않는 업무 경로입니다'가 난다. 결제 화면은 `src/app/[lang]/billing/page.tsx`.
- 최신 마이그레이션 0058.

## §0 할 일 1번: 실패하는 시험부터
`tests/pg/pgr67_billing_notify.test.ts`(200줄 이하)를 먼저 쓰고 §1 전에 B1·B7 이 실패하는지 보고서에 적는다. 셋업은 `tests/pg/w4_bs1_payment.test.ts:1-30` 그대로(initTestDb, seedBillingForCompany, grantPayment companyA·memberA 와 companyB·memberB, safeFetch 목). userNoPermId 의 member 는 권한이 없다. 관리자 Client(adminConfig)로 outbox 행을 직접 INSERT 하는 시험은 `INSERT INTO app.outbox_event (id, company_id, topic, aggregate_type, aggregate_id, dedupe_key, payload) VALUES (app.uuidv7(), $1, $2, 'payment', $3, $4, $5::jsonb)`.

| 이름 | 입력 | 기대 |
|---|---|---|
| B1 | companyA 에 `payment_failed`, payload `{"payment_id":"<uuid>","reason":"CARD_DECLINED"}` | notification_inbox 에 companyA·memberA 1행: title '결제에 실패했습니다', priority 'HIGH', notification_type 'BILLING', action_url '/billing', branch_id NULL. 권한 없는 member 0행, companyB 0행 |
| B2 | `renewal_price_increase`, payload `{"subscriptionId":"<uuid>","previousKrw":"99000","newKrw":"129000"}` | memberA 1행: title '요금이 올라 자동결제를 멈췄습니다', body 에 '99,000원' 과 '129,000원' 포함, priority 'HIGH' |
| B3 | `payment_refunded`, payload `{"refundId":"<uuid>","paymentId":"<uuid>","amountKrw":"55000"}` | memberA 1행: title '환불이 완료되었습니다', body 에 '55,000원' 포함, priority 'NORMAL' |
| B4 | B2 와 같은 company·topic·dedupe_key 로 `ON CONFLICT (company_id, topic, dedupe_key) DO NOTHING` 다시 INSERT | 알림 행 수 그대로(늘지 않음) |
| B5 | topic `payment_paid`, `idempotency`, `refund_stuck` 각각 | 알림 0행 |
| B6 | memberA 의 payment 권한을 `valid_to = now() - interval '1 minute'` 로 바꾼 뒤 B1 | 알림 0행(끝나면 되돌린다) |
| B7 | 실제 흐름: `w4_bs1_payment.test.ts:78-90` 4번 시험처럼 prepare → 금액 위변조 verify(→ FAILED) | companyA memberA 에 '결제에 실패했습니다' 1행 |
| B8 | B1 에서 생긴 행으로 `PATCH /api/v2/groupware/notifications/[id]/read`(`src/app/api/v2/groupware/notifications/[id]/read/route.ts`, memberA 토큰 aal2, companyA) | 200, 그 행 is_read true(지금은 400) |

## §1 마이그레이션 `db/migrations/0059_billing_notification_trigger.sql`
1. `CREATE OR REPLACE FUNCTION app.notify_billing_event() RETURNS trigger LANGUAGE plpgsql SET search_path = app, pg_temp AS $$ ... $$;` — **SECURITY DEFINER 를 붙이지 마라**(넣는 쪽 권한·RLS 그대로 따른다).
   - `NEW.topic` 이 `payment_failed`·`renewal_price_increase`·`payment_refunded` 가 아니면 `RETURN NEW`.
   - 제목·본문·중요도:
     - payment_failed: '결제에 실패했습니다' / '카드 결제가 완료되지 않았습니다. 결제 화면에서 결제 수단을 확인해 주세요.' / 'HIGH'
     - renewal_price_increase: '요금이 올라 자동결제를 멈췄습니다' / '다음 결제 금액이 ' || to_char((NEW.payload->>'previousKrw')::numeric, 'FM999,999,999,999') || '원에서 ' || to_char((NEW.payload->>'newKrw')::numeric, 'FM999,999,999,999') || '원으로 올라 자동결제를 하지 않았습니다. 결제 화면에서 확인해 주세요.' / 'HIGH'
     - payment_refunded: '환불이 완료되었습니다' / to_char((NEW.payload->>'amountKrw')::numeric, 'FM999,999,999,999') || '원이 환불되었습니다. 카드사에 따라 3~7영업일 걸릴 수 있습니다.' / 'NORMAL'
   - `INSERT INTO app.notification_inbox (company_id, recipient_member_id, title, body, action_url, notification_type, priority) SELECT DISTINCT NEW.company_id, g.member_id, v_title, v_body, '/billing', 'BILLING', v_priority FROM app.permission_grant g JOIN app.member m ON m.id = g.member_id AND m.company_id = g.company_id AND m.status = 'ACTIVE' AND m.cancelled_at IS NULL WHERE g.company_id = NEW.company_id AND g.resource_type = 'payment' AND g.action IN ('create','update') AND g.scope_type = 'COMPANY' AND g.cancelled_at IS NULL AND g.valid_from <= clock_timestamp() AND (g.valid_to IS NULL OR g.valid_to > clock_timestamp());`
   - `RETURN NEW;`
2. `CREATE TRIGGER outbox_billing_notify AFTER INSERT ON app.outbox_event FOR EACH ROW WHEN (NEW.topic IN ('payment_failed','renewal_price_increase','payment_refunded')) EXECUTE FUNCTION app.notify_billing_event();`
3. 트리거 함수 안에서 오류를 삼키지 마라(EXCEPTION WHEN OTHERS 금지) — 알림을 못 넣으면 결제 트랜잭션도 실패해야 시험이 잡는다. 권한 오류가 나면 멈추고 보고서에 오류 원문을 적어라.

## §2 알림 링크 허용
`src/server/groupware/w4/notifications.ts:66-77` ALLOWED_PREFIXES 배열에 `'/billing'` 한 줄 추가. 다른 줄은 바꾸지 마라.

## §3 끝내기
verify 를 포그라운드로 끝까지 돌려 exit 0 을 확인한다(PG ECONNREFUSED 5432 면 멈추고 보고). `REPORT_PGR67-BILLNOTI.md`: 바뀐 파일과 줄 수, §0 구현 전 실패 이름, verify 단계별 결과(파일별 통과 수), 남은 막음 표(없으면 '없음'). owns 파일과 PLAN.md 만 `git add` 하고 `git commit -m "PGR67-BILLNOTI: 결제 실패·가격 인상·환불 완료 알림함 트리거"`.

## 금지
- `src/server/billing/payments/effects.ts:94-103`, `src/server/billing/autopay/renewal.ts:75-80`, `db/migrations/0052_refund_operator.sql` 수정 금지(트리거로만 덮는다). 이미 적용된 옛 마이그레이션 수정 금지.
- 트리거 함수에 SECURITY DEFINER, `EXCEPTION WHEN OTHERS`, RLS 끄기(`SET row_security = off`, `ALTER TABLE ... DISABLE ROW LEVEL SECURITY`) 금지.
- 기존 시험 파일 수정·단언 삭제 금지. owns 밖 커밋 금지, 백그라운드 실행 금지, BOM 금지.
