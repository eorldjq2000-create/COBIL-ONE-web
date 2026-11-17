---
intent: "PGR85-REFUND: v2 구독 결제가 운영자 환불로 COMPLETED 되면, 그 청구서의 쿠폰 사용 기록을 REFUNDED 로 되돌려 쿠폰 횟수를 복원하고, 그 결제로 개통된 추가 좌석·부가 옵션 entitlement(기간 끝이 그 청구서 기간 끝인 행)를 지금 끝낸다. 환불 확정 SQL 함수 한 곳에서 처리한다"
risk: high
bundle: "환불 SECURITY DEFINER 함수(operator_refund_finish) 재정의는 고위험 DB 변경이라 갱신 계약 PGR84 와 섞지 않고 따로 검수한다"
base: "c1afb33a"
owns:
  - db/migrations/0066_refund_restore_extras.sql
  - tests/pg/pgr85_refund_restore.test.ts
  - REPORT_PGR85-REFUND.md
owns_source: "클로드 조사(PGR83 병합 기준, 사실 원문 A:/lanes/_drafts/PGR85-REFUND/FACTS.md). 새 마이그레이션 0066 하나에 coupon_restore_for_company 신설, coupon_restore 재정의, operator_refund_finish(0062:481-606 복사) 재정의를 담는다. TS 파일은 고치지 않는다. 환불 흐름 시험은 w4_bs2_refund 계열 셋과 pgr70_token_refund 를 verify 에 넣었다."
tests_checked:
  - "operator_refund_finish 호출부: apps/admin/src/server/refunds.ts:80-98(운영자 환불 TX2), apps/admin/src/server/refundReconcile.ts:94(크론 대사). 둘 다 TS 를 고치지 않는다. 환불 시험 w4_bs2_refund·w4_bs2_refund_fix·w4_bs2_refund_reconcile·pgr70_token_refund 와 쿠폰 시험 pgr81_coupon_store, 결제 확정 시험 pgr83_paid_extras 는 verify 에 넣어 수정 없이 통과해야 한다"
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr85_refund_restore.test.ts tests/pg/w4_bs2_refund.test.ts tests/pg/w4_bs2_refund_fix.test.ts tests/pg/w4_bs2_refund_reconcile.test.ts tests/pg/pgr70_token_refund.test.ts tests/pg/pgr81_coupon_store.test.ts tests/pg/pgr83_paid_extras.test.ts tests/pg/sec_hardening.test.ts tests/pg/pgr4_i_db.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR85-REFUND — 환불 때 쿠폰 복원, 추가 좌석·부가 옵션 종료

## 확정 사실 (클로드·조사 에이전트, 원문 A:/lanes/_drafts/PGR85-REFUND/FACTS.md)

- v2 구독 결제를 REFUNDED 로 바꾸는 곳은 SQL 함수 `app.operator_refund_finish(p_refund_id uuid, p_outcome text, p_provider_refund_id text, p_failure_reason text) returns text` 한 곳이다. 현행 정의는 db/migrations/0062_token_purchase.sql:481-606, 권한 :608-609(`revoke all ... from public; grant execute ... to cobil_admin;`). 호출부는 apps/admin/src/server/refunds.ts:80-98, apps/admin/src/server/refundReconcile.ts:94 둘이고, 둘 다 `getAdminPool()`(cobil_admin)이며 `app.begin_request` 를 부르지 않는다. 고객 앱(src/)에는 v2 환불 실행 경로가 없다.
- 그래서 환불 경로에서 `app.current_company_id()`(0001_init.sql:3402-3430)는 NULL 이다. PGR81 의 `app.coupon_restore(p_invoice_id)`(0065_platform_coupon.sql)는 컨텍스트가 없으면 `CONTEXT_REQUIRED` 를 돌려주고, EXECUTE 도 cobil_app 에만 있다 → 환불 경로에서 그대로 부를 수 없다.
- `operator_refund_finish` 는 SECURITY DEFINER 이고, :516-526 SUCCEEDED 분기에서 refund COMPLETED·payment REFUNDED, :528-552 TOKEN 이면 토큰 회수, :554-555 `select subscription_invoice_id into v_invoice_id`, :557-568 `if v_invoice_id is not null then` 청구서 VOID·구독 CANCELLED(구독 UPDATE 는 :562-567), :570-576 outbox `payment_refunded`, :578 `return 'COMPLETED'`. 이 함수는 FORCE RLS 표(subscription_invoice·subscription)를 회사 컨텍스트 없이 이미 고친다 — 같은 블록 안에서 coupon_redemption·entitlement 도 고칠 수 있다. 근거: 마이그레이션 러너가 슈퍼유저 `postgres`(scripts/db/migrate.mjs:19)라 SECURITY DEFINER 함수 소유자가 슈퍼유저이고, 슈퍼유저는 FORCE RLS 를 우회한다. 호출 역할 cobil_admin 자체는 `NOBYPASSRLS`(0042_operator_role_split.sql:5)다. **소유자를 비슈퍼유저로 바꾸면 이 함수의 UPDATE 가 조용히 0행이 된다.**
- entitlement 에 결제 열이 없어서, 같은 구독·같은 청구 기간 끝을 가진 결제가 둘 이상이면(지금 v2 에는 기간 중간 추가 구매가 없다 — PGR86 범위) 하나를 환불할 때 그 기간의 추가 좌석·부가 옵션 행이 함께 끝난다. 이번 조각의 알려진 한계로 보고서에 적는다. :510-511 에서 refund 가 `PG_REQUESTED` 가 아니면 `NOOP` 이라 같은 환불로 두 번 실행되지 않는다.
- 환불은 항상 전액이다(refund.amount_krw = payment.amount_krw). PARTIALLY_REFUNDED 로 가는 코드는 없다.
- PGR83 이후 결제 확정은 추가 좌석·부가 옵션을 `app.entitlement` 새 행(feature_code `maxStaff`·`addon_hometax`·`addon_bank`, `valid_to = ((endsOn::date + 1)::timestamp at time zone 'Asia/Seoul')`)으로 넣는다. entitlement 에는 payment 열이 없고 `subscription_id` 만 있다. 청구서 `app.subscription_invoice.billing_period_end`(0001:2786, date) = 그 결제 견적의 endsOn 이다. 그래서 "그 결제로 개통된 행" = 같은 회사·같은 구독·위 feature_code·`valid_to = ((billing_period_end + 1)::timestamp at time zone 'Asia/Seoul')`·아직 끝나지 않은 행이다.
- 기존 시험 단언: w4_bs2_refund.test.ts:94-96·146, w4_bs2_refund_reconcile.test.ts:83·88 이 outbox `payment_refunded` 행 수를 센다 → 새 outbox 이벤트는 만들지 않는다. entitlement·coupon_redemption 을 세는 기존 환불 단언은 없다.
- 적용된 마이그레이션은 고치지 않는다(migrate.mjs 체크섬). 새 번호는 0066(0065 는 PGR81).

## 할 일

### §0 실패하는 시험 먼저

`tests/pg/pgr85_refund_restore.test.ts` 를 새로 만든다. 준비부는 tests/pg/w4_bs2_refund.test.ts:1-83 을 그대로 따르되(`ALTER ROLE cobil_admin LOGIN`, `setAdminPool`, `seedPlatformOperators`, MFA 완료, `makeOpReq`, `refundPOST` from `apps/admin/src/app/api/v2/operator/refunds/route`) `initTestDb('pgr85_rf')` 로 한다. beforeAll 에서 adminClient 로 `INSERT INTO app.platform_setting (setting_key, value) VALUES ('billing.checkout_extended', 'true'::jsonb), ('billing.extra_seat_price', '5000'::jsonb) ON CONFLICT (setting_key) DO UPDATE SET value = excluded.value`. `createPaid(body)` 는 w4_bs2_refund.test.ts:69-77 과 같되 입력 `body` 를 받고, 포트원 금액은 `calculateQuote(client as any, companyAId, body)` 의 `totalKrw` 로 한다. 환불은 구독을 CANCELLED 로 바꾸므로 **각 시험 시작에** `UPDATE app.subscription SET status='ACTIVE' WHERE company_id=$1` 를 한다. 쿠폰은 tests/pg/pgr81_coupon_store.test.ts 와 같은 `INSERT INTO app.platform_coupon` 으로 넣는다. 취소 응답은 w4_bs2_refund.test.ts:84 와 같은 `cancelHandler`.

| 시험 이름 | 입력 | 기대 |
|---|---|---|
| F1 `'환불 완료면 쿠폰 사용 기록이 REFUNDED 가 되고 쿠폰 횟수가 돌아온다'` | RECURRING 정액 10000 `max_uses 1` 쿠폰 `RF10K` → `createPaid({ ...QUOTE_INPUT, couponCode: 'rf10k' })` → 환불 전 확인 → `refundPOST` (SUCCEEDED) | 환불 전: 그 결제의 `coupon_redemption` 1행 `status='ACTIVE'`, 쿠폰 `current_uses=1`. 환불 뒤: 200 `COMPLETED`; 그 행 `status='REFUNDED'`, `refunded_at IS NOT NULL`; 쿠폰 `current_uses=0` |
| F2 `'환불 완료면 그 결제로 개통된 추가 좌석·부가 옵션이 지금 끝난다'` | `createPaid({ ...QUOTE_INPUT, seats: 13, extraSeats: 3, addons: { addon_bank: 2 } })` → 같은 구독으로 adminClient 가 다른 기간 행 1개 INSERT(`feature_code='addon_bank'`, `limit_value=1`, `valid_from=clock_timestamp()`, `valid_to='2027-03-01 00:00:00+09'`) → `refundPOST` (SUCCEEDED) | 환불 뒤: `feature_code IN ('maxStaff','addon_bank') AND valid_to <= clock_timestamp()` 이면서 환불 전 `valid_to='2027-01-01 00:00:00+09'` 이던 두 행이 끝남(조회: 환불 전에 두 행 id 를 기억해 두고 환불 뒤 별도 쿼리에서 그 id 로 `valid_to <= clock_timestamp()` 확인); 다른 기간 행은 `valid_to='2027-03-01 00:00:00+09'` 그대로 |
| F3 `'환불 거절(REJECTED)이면 쿠폰·좌석은 그대로'` | RECURRING 정액 10000 `RF10KB`(max_uses 없음) → `createPaid({ ...QUOTE_INPUT, couponCode: 'rf10kb', extraSeats: 1, seats: 11 })` → `cancelHandler = () => new Response(JSON.stringify({ type: 'PAYMENT_NOT_PAID' }), { status: 400 })`(w4_bs2_refund.test.ts:140 과 같음) → `refundPOST` | 409 `REFUND_REJECTED`; refund `status='FAILED'`; 그 결제 기록 `status='ACTIVE'`, 쿠폰 `current_uses=1`; 그 결제의 maxStaff 행 `valid_to='2027-01-01 00:00:00+09'` 그대로 |
| F4 `'같은 환불로 finish 를 다시 불러도 쿠폰 횟수는 한 번만 준다'` | F1 의 refundId 로 adminClient `SELECT app.operator_refund_finish($1, 'SUCCEEDED', null, null)` | 반환 `'NOOP'`; `RF10K` `current_uses=0` 그대로 |
| F5 `'고객 컨텍스트의 coupon_restore 는 그대로 동작한다'` | RECURRING 정액 5000 `RS5K` → `createPaid({ ...QUOTE_INPUT, couponCode: 'rs5k' })` → 회사 A 로 begin_request 한 cobil_app 연결(tests/pg/pgr81_coupon_store.test.ts 의 `runWithTx` 방식)에서 `SELECT app.coupon_restore($1)`(그 청구서 id) | `{ ok: true, restored: 1 }`; 기록 `REFUNDED`; 같은 호출 두 번째는 `restored: 0` |

§1 전에 돌려 실패를 보고서에 적는다.

### §1 `db/migrations/0066_refund_restore_extras.sql` (새 파일, 이 순서)

1. 내부 함수 `app.coupon_restore_for_company(p_company_id uuid, p_invoice_id uuid) returns integer`, `language plpgsql volatile security definer set search_path = pg_catalog, app, pg_temp`. 본문은 0065 `app.coupon_restore` 의 `for v_r in ... loop ... end loop;` 를 그대로 옮기되 `v_company` 대신 `p_company_id` 를 쓰고 `return v_n;`. 뒤에 `revoke all on function app.coupon_restore_for_company(uuid, uuid) from public;` — **다른 역할에 grant 하지 않는다**(호출은 아래 두 SECURITY DEFINER 함수 안에서만).
2. `create or replace function app.coupon_restore(p_invoice_id uuid)` 재정의: 0065 와 같은 시그니처·옵션. `v_company is null` 이면 지금처럼 `CONTEXT_REQUIRED`, 아니면 `return jsonb_build_object('ok', true, 'restored', app.coupon_restore_for_company(v_company, p_invoice_id));`. 뒤에 `revoke all on function app.coupon_restore(uuid) from public; grant execute on function app.coupon_restore(uuid) to cobil_app;` 를 명시한다.
3. `create or replace function app.operator_refund_finish(...)`: **0062_token_purchase.sql:481-606 을 복사**한다. 바꾸는 곳은 둘뿐이다: (가) :487 `set search_path = app, pg_temp` → `set search_path = pg_catalog, app, pg_temp`, (나) 아래 두 문장 추가. 함수 위에 주석 `-- 소유자는 슈퍼유저(마이그레이션 러너 postgres)여야 한다: FORCE RLS 표를 회사 컨텍스트 없이 고친다. 소유자 변경 금지.` 를 단다. 복사한 뒤 :557 `if v_invoice_id is not null then` 블록 안 구독 CANCELLED UPDATE(:562-567) 바로 뒤, `end if;`(:568) 앞에 아래 둘만 더한다:
   ```sql
   perform app.coupon_restore_for_company(v_company_id, v_invoice_id);

   update app.entitlement e
      set valid_to = clock_timestamp(), updated_at = clock_timestamp()
     from app.subscription_invoice i
    where i.id = v_invoice_id and i.company_id = v_company_id
      and e.company_id = v_company_id and e.subscription_id = i.subscription_id
      and e.feature_code in ('maxStaff', 'addon_hometax', 'addon_bank')
      and e.cancelled_at is null
      and e.valid_to = ((i.billing_period_end + 1)::timestamp at time zone 'Asia/Seoul')
      and e.valid_to > clock_timestamp();
   ```
   끝에 0062:608-609 와 같은 `revoke all ... from public; grant execute ... to cobil_admin;`.

### §2 보고서·커밋

`REPORT_PGR85-REFUND.md`: §0 첫 실행 실패, 시험 이름별 결과, verify 꼬리, 0062 본문과 0066 재정의의 차이(`diff` 로 search_path 한 줄·주석·더한 두 문장만 나오는지), 남은 막음 표(같은 청구 기간 결제가 둘 이상이면 entitlement 를 결제별로 구분 못 함 — PGR86 에서 다시 본다, 부분 환불 없음 — 지금 코드가 전액만 한다, 모듈 entitlement 는 환불 때 끝내지 않음 — 이번 범위 밖, 부가 옵션 접근 검사 addonGate.ts 는 Firestore 기반). 커밋: `feat(billing): PGR85 환불 완료 때 쿠폰 복원과 추가 좌석·부가 옵션 종료`.

## 금지 (쉬운 길 이름으로)

- 0052·0062·0065 등 적용된 마이그레이션 파일을 고치지 마라 — 새 0066 에서 create or replace 만.
- `coupon_restore_for_company` 를 cobil_app·cobil_admin 에 grant 하지 마라(회사 id 를 인자로 받으므로 열면 남의 회사 쿠폰을 되돌릴 수 있다).
- 운영자 환불 경로에 회사 컨텍스트를 만들려고 `app.request_context` 행을 넣거나 `set_config('app.company_id', ...)` 를 부르지 마라. 처리는 operator_refund_finish 안 SQL 로만.
- 새 outbox 이벤트(특히 `payment_refunded` 토픽 추가 행)를 만들지 마라 — w4_bs2_refund.test.ts:94-96 이 깨진다.
- 모듈 entitlement(core·scm 등)와 무기한(valid_to NULL) 행은 건드리지 마라. 위 feature_code 셋과 그 청구서 기간 끝 행만.
- apps/admin/src/server/refunds.ts·refundReconcile.ts 는 고치지 마라(owns 밖).
- 기존 시험 단언을 고치거나 지우거나 skip 하지 마라.
- 하네스·시험은 포그라운드로만 돌린다. 백그라운드로 띄우고 기다리지 마라. WSL PG 가 꺼져 있으면(ECONNREFUSED 5432) `wsl -d Ubuntu -u root -- service postgresql start` 를 포그라운드로 한 번 부르고 다시 돌린다.
