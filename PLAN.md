---
intent: "PGR81-COUPONSTORE: v2 결제 경로(Postgres)용 플랫폼 전역 쿠폰 저장소를 만든다 — 전역 쿠폰 표 app.platform_coupon, 사용 기록 app.coupon_redemption 열 확장, 조회·사용·복원 SECURITY DEFINER 함수 3개, 옛 계산기를 그대로 재사용하는 서버 모듈 couponStore.ts. 견적·결제 연결은 다음 조각(PGR82)이다"
risk: high
base: "39dcd9bb"
owns:
  - db/migrations/0065_platform_coupon.sql
  - src/server/billing/coupons/couponStore.ts
  - src/server/billing/coupons/couponStore.test.ts
  - tests/pg/pgr81_coupon_store.test.ts
  - REPORT_PGR81-COUPONSTORE.md
owns_source: "클로드 조사(rebuild/pgr35-all HEAD 39dcd9bb, 사실 원문 A:/lanes/_drafts/PGR81-COUPONSTORE/FACTS.md). 마지막 마이그레이션 0064_portal_invite_accept.sql, 0065 비어 있음. app.coupon 과 app.coupon_redemption 은 0001_init.sql:2816-2843 에만 있고 이후 마이그레이션 언급 0건. 전역 데이터 선례는 0055_platform_setting.sql:1-22(회사 열 없는 표, RLS enable, revoke public, SECURITY DEFINER 읽기 함수). SECURITY DEFINER 선례 0064:1-44. 옛 계산기 src/lib/billing/coupons/couponCalculator.ts(142줄, import 는 ./types 하나뿐인 순수 함수). v2 코드(quote.ts, payments/prepare.ts, payments/effects.ts)의 쿠폰 언급 0건이라 이 조각이 바꾸는 기존 함수의 호출부는 없다. 새 파일만 만든다."
tests_checked: "지킬 시험(단언 변경 금지): tests/pg/sec_hardening.test.ts(모든 app 표 RLS enable 검사 :80-87), tests/pg/pgr4_i_db.test.ts, tests/pg/begin_request.test.ts, tests/pg/pgr80_portal_accept_cobil_app.test.ts, src/lib/billing/coupons/couponCalculator.test.ts, src/lib/billing/coupons/couponCalculator.proration.test.ts, src/lib/billing/coupons/couponCalculator.midtermScope.test.ts."
verify: npx tsc --noEmit -p . && npm run typecheck:strict && npx vitest run src/server/billing/coupons src/lib/billing/coupons && npx vitest run -c vitest.pg.config.mts tests/pg/pgr81_coupon_store.test.ts tests/pg/sec_hardening.test.ts tests/pg/pgr4_i_db.test.ts tests/pg/begin_request.test.ts tests/pg/pgr80_portal_accept_cobil_app.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/firebase-ratchet.mjs && npm run lint
attempt: 2
prior_failure:
  - "1회차: 구현·시험은 다 만들었으나 시험을 백그라운드로 띄우고 기다리다 멈춰 보고서·커밋 없이 끝났다"
  - "1회차: 새 시험 tests/pg/pgr81_coupon_store.test.ts:29,32 의 매개변수 이름 userId 가 lint 경고(no-restricted-syntax) 2건을 만들어 npm run lint 가 warnings 222 > 220 으로 실패했다"
open:
  - none
---

## 2회차 할 일 (이것만 한다 — 1회차 결과물은 작업 트리에 그대로 있다)

클로드가 1회차 결과를 검수했다: tsc PASS, 단위 33/33, PG `tests/pg/pgr81_coupon_store.test.ts` 18/18, line-guard·error-leak-guard·firebase-ratchet PASS. 남은 것은 아래 셋뿐이다. 0065 마이그레이션·couponStore.ts·couponStore.test.ts 는 **고치지 마라**.

1. `tests/pg/pgr81_coupon_store.test.ts:29` `runWithTx` 의 매개변수 `userId: string` 을 `uid: string` 으로, :32 `[userId, companyId]` 를 `[uid, companyId]` 로 바꾼다. 이 두 군데 말고는 시험 파일을 바꾸지 마라(단언 변경 금지).
2. verify 를 **포그라운드로** 한 번 끝까지 돌린다. `npm run lint` 출력이 `errors=0` 이고 warnings 가 220 이하인지 본다. PG 가 ECONNREFUSED 5432 면 `wsl -d Ubuntu -u root -- service postgresql start` 를 포그라운드로 한 번 부르고 다시 돌린다. 백그라운드 작업을 띄우고 기다리지 마라.
3. 아래 본문 `## 완료`(:280 근처)대로 `REPORT_PGR81-COUPONSTORE.md` 를 쓰고(1회차 §0 실패 기록은 "1회차 기록 없음 — 클로드 검수 수치로 대신" 으로 적는다), owns 파일만 `git add` 해서 커밋 1개를 만든다. 커밋 메시지는 본문에 적힌 그대로.

# PGR81-COUPONSTORE 플랫폼 전역 쿠폰 저장소 (v2 결제 쿠폰 조각 ②)

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- 쿠폰은 사장님(운영자)이 발급하고 **모든 회사가 같은 코드로 쓴다**. 그런데 기존 `app.coupon`(0001_init.sql:2817-2830)은 `company_id NOT NULL` + RLS 정책 `company_id = app.current_company_id()`(0001:3888-3897, FORCE)라서 cobil_app 으로는 다른 회사 행이 안 보인다. 그래서 전역 쿠폰은 **회사 열이 없는 새 표 `app.platform_coupon`** 에 둔다(선례 0055_platform_setting.sql:3-12). 기존 `app.coupon` 은 건드리지 않는다.
- 사용 기록은 기존 `app.coupon_redemption`(0001:2832-2843, 회사별 행, unique(company_id, coupon_id, subscription_invoice_id))을 그대로 쓰고 열만 더한다. 이 unique 가 멱등 키다(옛 Firestore 문서 id `{CODE}_{company}_{paymentId}` 대체).
- 0001 은 이미 적용된 마이그레이션이라 고치면 `scripts/db/migrate.mjs` 체크섬 오류가 난다. 새 파일 0065 에서만 바꾼다.
- 새 표는 0001 의 일괄 루프(0001:3855-3899)를 지나지 않으므로 RLS·권한을 이 파일에서 직접 건다. `tests/pg/sec_hardening.test.ts:80-87` 이 모든 app 표의 RLS enable 을 검사한다.
- 옛 계산기 `src/lib/billing/coupons/couponCalculator.ts` 의 `calculateCouponDiscount(input: CouponCalculationInput)`(:66) 는 순수 함수다(import 는 `./types` 하나). **그대로 import 해서 쓴다.** 규칙: 정률 `Math.floor(eligible*value/100)`, 정액 `min(eligible, value)`, 시작 전 `COUPON_NOT_STARTED`, 만료 `COUPON_EXPIRED`, 비활성 `COUPON_INACTIVE`, 총 한도(`max_redemptions>0` 일 때만) `COUPON_MAX_REDEMPTIONS_REACHED`, 회사당 한도 `COUPON_COMPANY_LIMIT_REACHED`, 첫 결제 한정 `COUPON_FIRST_PAYMENT_ONLY`, 모듈 한정 `COUPON_MODULE_NOT_ELIGIBLE`, 할인 후 0원 이하 `FINAL_AMOUNT_ZERO_OR_LESS`.
- 옛 타입 `Coupon`(types.ts:4-19): code, type('PERCENT'|'AMOUNT'), value, applies('FIRST'|'RECURRING'), months?, modules?, max_redemptions(0 이하 = 무제한), redemption_count, per_company_limit, starts_at, ends_at(string|Date), active.
- 첫 결제 판정(옛: 그 회사 success 결제 0건)은 v2 에서 `app.payment.status in ('PAID','PARTIALLY_REFUNDED','REFUNDED')` 가 0건인 것으로 한다(환불했다고 다시 첫 결제가 되지 않게 — 의도한 강화).
- PG 시험에서 cobil_app 컨텍스트는 `tests/pg/begin_request.test.ts:72` 처럼 트랜잭션 안에서 `SELECT app.begin_request($1, $2)`(사용자 id, 회사 id)로 세운다. 시드는 `env.seed.userAId/companyAId`, `env.seed.userBId/companyBId`.
- 줄 수 상한: 모든 파일 200줄 이하(`scripts/harness/line-guard.mjs`).

## §0 할 일 1번: 실패하는 시험부터
`tests/pg/pgr81_coupon_store.test.ts` 를 새로 만든다. 준비부는 `tests/pg/pgr80_portal_accept_cobil_app.test.ts:1-31` 의 import·beforeAll·afterAll 구조를 따른다. `env = await initTestDb('pgr81_coupon')` 로 시험 DB 를 만들고 afterAll 에서 `cleanupTestDb` 한다. `setPool`·`makeReq` 는 쓰지 않는다(라우트를 거치지 않는다). postgres `adminClient`(adminConfig) 1개와 cobil_app 직접 접속 `appA = new Client({ host: '127.0.0.1', port: 5432, user: 'cobil_app', database: env.testDbName })`, 같은 설정의 `appA2`, `appB` 를 연다. 각 호출은 `BEGIN` → `SELECT app.begin_request($1,$2)`(A 는 userAId·companyAId, B 는 userBId·companyBId) → 함수 호출 → `COMMIT` 이다(C3 만 begin_request 없이).
- 결제·청구서 준비는 `tests/pg/me_profile.test.ts:44-59` 의 billing_account → plan_version → subscription → subscription_invoice → payment INSERT 를 adminClient 로 그대로 따라 한다(회사 A 청구서 3개 inv1·inv2·inv3, 회사 B 청구서 1개 invB, 청구서 상태는 `'ISSUED'`). 회사 B 도 billing_account·plan_version·subscription 을 먼저 넣는다. `invoice_no` 는 `'PGR81-A1'`·`'PGR81-A2'`·`'PGR81-A3'`·`'PGR81-B1'` 처럼 모두 다르게 한다(unique(company_id, tax_unit_id, invoice_no), 0001_init.sql). payment 는 C4·C7·C18 에서만 넣고 `provider_payment_id` 도 시험마다 다르게 한다. 회사 A 에 PAID payment 가 생기면 그 뒤 시험의 isFirstPayment 가 바뀌므로, C4·C7·C18 의 FIRST 쿠폰 판정은 각 시험 안에서만 단언한다.
- 쿠폰은 adminClient 로 `INSERT INTO app.platform_coupon (code, name, discount_type, discount_rate, discount_amount_krw, valid_from, valid_to, max_uses, per_company_limit, status) VALUES (...) RETURNING id` 로 넣는다. 각 시험은 고유한 코드를 쓴다.
- §1·§2 전에 돌려 실패(함수·표 없음)를 보고서에 적는다.

| 이름 | 준비·호출 | 기대 |
|---|---|---|
| C1 `'cobil_app 회사 컨텍스트에서 전역 쿠폰을 코드로 찾는다'` | PERCENTAGE 20 쿠폰 `WELCOME20` → appA 에서 `lookupCoupon(appA, '  welcome20 ')` | `ok=true`, `coupon.code='WELCOME20'`, `coupon.discount_rate=20`, `companyActiveRedemptions=0`, `isFirstPayment=true` |
| C2 `'cobil_app 은 platform_coupon 을 직접 읽지 못한다'` | appA 에서 `SELECT id FROM app.platform_coupon` | reject, `code='42501'` |
| C3 `'begin_request 없이 부르면 CONTEXT_REQUIRED'` | appA 에서 BEGIN 후 begin_request 없이 lookupCoupon, redeemCoupon, restoreCoupon 각각 → ROLLBACK | 셋 다 `ok=false`, `error='CONTEXT_REQUIRED'`; adminClient 로 coupon_redemption 0행 |
| C4 `'PAID 결제가 있으면 isFirstPayment=false'` | 회사 A 에 PAID payment 1건 → lookupCoupon | `isFirstPayment=false`; 회사 B 컨텍스트(appB) lookupCoupon 은 `isFirstPayment=true` |
| C5 `'evaluateCoupon 정률 20% 는 100000 에서 20000 할인'` | `evaluateCoupon(appA, { code: 'WELCOME20', baseAmount: 100000 })` | `valid=true`, `discountAmount=20000`, `finalAmount=80000`, `couponId` = 그 쿠폰 id |
| C6 `'evaluateCoupon 없는 코드는 COUPON_NOT_FOUND, 할인 0'` | 코드 `'NOPE999'` | `valid=false`, `errorCode='COUPON_NOT_FOUND'`, `discountAmount=0`, `finalAmount=100000` |
| C7 `'redeemCoupon 이 사용 기록 1행과 사용 횟수 1 을 만든다'` | 회사 A PAID payment(inv1) → `redeemCoupon(appA, { couponId, invoiceId: inv1, paymentId, discountKrw: 20000, originalKrw: 100000, finalKrw: 80000 })` | `ok=true`, `alreadyRedeemed=false`, `redemptionId` 있음; adminClient: `current_uses=1`, 기록 행 `status='ACTIVE'`, `original_amount_krw=100000`, `final_amount_krw=80000`, `discount_applied_krw=20000`, `payment_id` = 그 payment |
| C8 `'같은 청구서로 다시 부르면 alreadyRedeemed, 횟수 그대로'` | C7 과 같은 인자로 한 번 더 | `ok=true`, `alreadyRedeemed=true`, 같은 `redemptionId`; `current_uses=1`, 기록 1행 |
| C9 `'총 한도 1 이 차면 다른 회사는 COUPON_LIMIT_EXCEEDED'` | max_uses 1 쿠폰 → A 가 inv2 로 사용 → B 가 invB 로 사용 | B `ok=false`, `error='COUPON_MAX_REDEMPTIONS_REACHED'`; B 기록 0행; `current_uses=1` |
| C10 `'회사당 한도 1 이면 같은 회사 두 번째는 COUPON_COMPANY_LIMIT_REACHED'` | max_uses null, per_company_limit 1 → A inv1 사용 → A inv2 사용 | 두 번째 `ok=false`, `error='COUPON_COMPANY_LIMIT_REACHED'`; A 기록 1행 |
| C11 `'금액이 맞지 않으면 COUPON_AMOUNT_INVALID'` | (20000, 100000, 70000), (100000, 100000, 0), (0, 100000, 100000) 세 번 | 셋 다 `error='COUPON_AMOUNT_INVALID'`; 기록 0행, `current_uses=0` |
| C12 `'다른 회사 청구서로는 INVOICE_NOT_FOUND'` | appA 컨텍스트에서 invoiceId = invB | `error='INVOICE_NOT_FOUND'`; 기록 0행 |
| C13 `'DISABLED 는 COUPON_INACTIVE, 기간 끝은 COUPON_EXPIRED, 시작 전은 COUPON_NOT_STARTED'` | status DISABLED 쿠폰 / valid_to = 어제 쿠폰 / valid_from = 내일 쿠폰 각각 redeemCoupon | 각각 그 코드; 기록 0행 |
| C14 `'동시에 두 번 사용하면 한도 1 쿠폰은 정확히 한 번만 성공'` | max_uses 1 쿠폰 → appA(inv1)와 appA2(inv2)가 각자 트랜잭션으로 `Promise.all` 동시 redeemCoupon | 성공 1, `COUPON_MAX_REDEMPTIONS_REACHED` 1; `current_uses=1`, 기록 1행 |
| C15 `'restoreCoupon 은 기록을 REFUNDED 로 바꾸고 횟수를 되돌리며 두 번째는 0'` | C7 처럼 사용 → `restoreCoupon(appA, inv1)` → 한 번 더 | 첫 `ok=true`, `restored=1`; 행 `status='REFUNDED'`, `refunded_at` not null; `current_uses=0`. 두 번째 `restored=0`, `current_uses=0` |
| C16 `'복원하면 회사당 한도가 다시 열린다'` | per_company_limit 1 → A inv1 사용 → restore → A inv2 사용 | 마지막 `ok=true`; ACTIVE 1행, REFUNDED 1행 |
| C17 `'회사 B 조회는 회사 A 사용 기록을 세지 않는다'` | A 가 inv1 로 사용 → appB lookupCoupon | `companyActiveRedemptions=0` |
| C18 `'FIRST 쿠폰은 지금 결제 말고 다른 PAID 결제가 있으면 COUPON_FIRST_PAYMENT_ONLY'` | applies FIRST 쿠폰. 회사 B 에 PAID payment P1(invB) 하나 → appB 에서 `redeemCoupon(paymentId=P1)` → 성공. 그다음 같은 쿠폰을 per_company_limit 2 로 둔 상태에서 회사 B 에 두 번째 청구서 invB2·PAID payment P2 를 넣고 `redeemCoupon(invoiceId=invB2, paymentId=P2)` | 첫 번째 `ok=true`(지금 결제 P1 은 세지 않음), 두 번째 `ok=false`, `error='COUPON_FIRST_PAYMENT_ONLY'`, 기록 1행. RECURRING 쿠폰으로 같은 두 번째 호출을 하면 `ok=true` |

## §1 마이그레이션 `db/migrations/0065_platform_coupon.sql` (새 파일, 아래 그대로)
```sql
-- 0065_platform_coupon.sql: 플랫폼 전역 쿠폰 저장소와 사용 기록·복원 함수 (PGR81)

create table if not exists app.platform_coupon (
  id uuid primary key default app.uuidv7(),
  code text not null unique check (code ~ '^[A-Z0-9_-]{3,30}$'),
  name text not null default '',
  discount_type text not null check (discount_type in ('FIXED_AMOUNT','PERCENTAGE')),
  discount_amount_krw bigint not null default 0 check (discount_amount_krw >= 0),
  discount_rate numeric(5,2) not null default 0 check (discount_rate between 0 and 100),
  applies text not null default 'FIRST' check (applies in ('FIRST','RECURRING')),
  months integer check (months is null or months > 0),
  modules text[] not null default '{}',
  max_uses integer check (max_uses is null or max_uses > 0),
  current_uses integer not null default 0 check (current_uses >= 0),
  per_company_limit integer not null default 1 check (per_company_limit > 0),
  valid_from timestamptz not null,
  valid_to timestamptz not null,
  status text not null default 'ACTIVE' check (status in ('ACTIVE','DISABLED')),
  created_at timestamptz not null default clock_timestamp(),
  created_by uuid references app.platform_operator(id),
  updated_at timestamptz not null default clock_timestamp(),
  updated_by uuid references app.platform_operator(id),
  check (valid_to >= valid_from),
  check ((discount_type = 'FIXED_AMOUNT' and discount_amount_krw > 0 and discount_rate = 0)
      or (discount_type = 'PERCENTAGE' and discount_rate > 0 and discount_amount_krw = 0))
);

alter table app.platform_coupon enable row level security;
revoke all on app.platform_coupon from public;
revoke all on app.platform_coupon from cobil_app;
create index if not exists platform_coupon_created_by_idx on app.platform_coupon (created_by);
create index if not exists platform_coupon_updated_by_idx on app.platform_coupon (updated_by);

alter table app.coupon_redemption
  add column if not exists payment_id uuid,
  add column if not exists original_amount_krw bigint not null default 0 check (original_amount_krw >= 0),
  add column if not exists final_amount_krw bigint not null default 0 check (final_amount_krw >= 0),
  add column if not exists status text not null default 'ACTIVE' check (status in ('ACTIVE','REFUNDED')),
  add column if not exists refunded_at timestamptz;

alter table app.coupon_redemption
  add constraint coupon_redemption_refund_state check ((status = 'REFUNDED') = (refunded_at is not null)),
  add constraint coupon_redemption_platform_coupon_fk foreign key (coupon_id) references app.platform_coupon(id),
  add constraint coupon_redemption_payment_fk foreign key (company_id, payment_id) references app.payment(company_id, id);

create index if not exists coupon_redemption_coupon_idx on app.coupon_redemption (coupon_id, company_id, status);
create index if not exists coupon_redemption_payment_idx on app.coupon_redemption (company_id, payment_id);

-- 1. 조회: 현재 회사 컨텍스트에서 코드로 전역 쿠폰과 그 회사의 사용 횟수·첫 결제 여부
create or replace function app.coupon_lookup(p_code text)
returns jsonb language plpgsql stable security definer
set search_path = pg_catalog, app, pg_temp as $$
declare
  v_company uuid := app.current_company_id();
  v_c app.platform_coupon;
  v_used integer;
  v_first boolean;
begin
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'CONTEXT_REQUIRED');
  end if;
  select * into v_c from app.platform_coupon where code = upper(btrim(coalesce(p_code, '')));
  if not found then
    return jsonb_build_object('ok', false, 'error', 'COUPON_NOT_FOUND');
  end if;
  select count(*)::int into v_used from app.coupon_redemption
   where company_id = v_company and coupon_id = v_c.id and status = 'ACTIVE' and cancelled_at is null;
  select not exists (
    select 1 from app.payment
     where company_id = v_company and status in ('PAID','PARTIALLY_REFUNDED','REFUNDED')
  ) into v_first;
  return jsonb_build_object(
    'ok', true,
    'coupon', jsonb_build_object(
      'id', v_c.id, 'code', v_c.code, 'discount_type', v_c.discount_type,
      'discount_amount_krw', v_c.discount_amount_krw, 'discount_rate', v_c.discount_rate,
      'applies', v_c.applies, 'modules', to_jsonb(v_c.modules), 'max_uses', v_c.max_uses,
      'current_uses', v_c.current_uses, 'per_company_limit', v_c.per_company_limit,
      'valid_from', v_c.valid_from, 'valid_to', v_c.valid_to, 'status', v_c.status),
    'company_active_redemptions', v_used,
    'is_first_payment', v_first);
end $$;

-- 2. 사용 기록: 쿠폰 행 잠금 → 같은 청구서 기록이 있으면 멱등 반환 → 한도 재확인 → 기록 + 횟수 +1
create or replace function app.coupon_redeem(
  p_coupon_id uuid, p_invoice_id uuid, p_payment_id uuid,
  p_discount_krw bigint, p_original_krw bigint, p_final_krw bigint)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, app, pg_temp as $$
declare
  v_company uuid := app.current_company_id();
  v_c app.platform_coupon;
  v_existing record;
  v_used integer;
  v_id uuid;
begin
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'CONTEXT_REQUIRED');
  end if;
  if p_invoice_id is null or p_discount_krw is null or p_original_krw is null or p_final_krw is null
     or p_discount_krw <= 0 or p_final_krw <= 0 or p_original_krw - p_discount_krw <> p_final_krw then
    return jsonb_build_object('ok', false, 'error', 'COUPON_AMOUNT_INVALID');
  end if;
  if not exists (select 1 from app.subscription_invoice where id = p_invoice_id and company_id = v_company) then
    return jsonb_build_object('ok', false, 'error', 'INVOICE_NOT_FOUND');
  end if;
  select * into v_c from app.platform_coupon where id = p_coupon_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'COUPON_NOT_FOUND');
  end if;
  select id, status into v_existing from app.coupon_redemption
   where company_id = v_company and coupon_id = v_c.id and subscription_invoice_id = p_invoice_id;
  if found then
    return jsonb_build_object('ok', true, 'already_redeemed', true,
      'redemption_id', v_existing.id, 'status', v_existing.status);
  end if;
  if v_c.status <> 'ACTIVE' then
    return jsonb_build_object('ok', false, 'error', 'COUPON_INACTIVE');
  end if;
  if clock_timestamp() < v_c.valid_from then
    return jsonb_build_object('ok', false, 'error', 'COUPON_NOT_STARTED');
  end if;
  if clock_timestamp() > v_c.valid_to then
    return jsonb_build_object('ok', false, 'error', 'COUPON_EXPIRED');
  end if;
  if v_c.max_uses is not null and v_c.current_uses >= v_c.max_uses then
    return jsonb_build_object('ok', false, 'error', 'COUPON_MAX_REDEMPTIONS_REACHED');
  end if;
  select count(*)::int into v_used from app.coupon_redemption
   where company_id = v_company and coupon_id = v_c.id and status = 'ACTIVE' and cancelled_at is null;
  if v_used >= v_c.per_company_limit then
    return jsonb_build_object('ok', false, 'error', 'COUPON_COMPANY_LIMIT_REACHED');
  end if;
  -- 결제 완료 처리가 지금 결제를 먼저 PAID 로 바꿀 수 있으므로 지금 결제(p_payment_id)는 세지 않는다
  if v_c.applies = 'FIRST' and exists (
    select 1 from app.payment
     where company_id = v_company and status in ('PAID','PARTIALLY_REFUNDED','REFUNDED')
       and id is distinct from p_payment_id
  ) then
    return jsonb_build_object('ok', false, 'error', 'COUPON_FIRST_PAYMENT_ONLY');
  end if;
  insert into app.coupon_redemption (company_id, coupon_id, subscription_invoice_id, payment_id,
    discount_applied_krw, original_amount_krw, final_amount_krw)
  values (v_company, v_c.id, p_invoice_id, p_payment_id, p_discount_krw, p_original_krw, p_final_krw)
  returning id into v_id;
  update app.platform_coupon set current_uses = current_uses + 1, updated_at = clock_timestamp()
   where id = v_c.id;
  return jsonb_build_object('ok', true, 'already_redeemed', false, 'redemption_id', v_id, 'status', 'ACTIVE');
end $$;

-- 3. 복원: 그 청구서의 ACTIVE 기록을 REFUNDED 로, 쿠폰 횟수 -1(0 미만 금지). 두 번째 호출은 restored 0
create or replace function app.coupon_restore(p_invoice_id uuid)
returns jsonb language plpgsql volatile security definer
set search_path = pg_catalog, app, pg_temp as $$
declare
  v_company uuid := app.current_company_id();
  v_r record;
  v_n integer := 0;
begin
  if v_company is null then
    return jsonb_build_object('ok', false, 'error', 'CONTEXT_REQUIRED');
  end if;
  for v_r in
    select id, coupon_id from app.coupon_redemption
     where company_id = v_company and subscription_invoice_id = p_invoice_id and status = 'ACTIVE'
     for update
  loop
    update app.coupon_redemption set status = 'REFUNDED', refunded_at = clock_timestamp() where id = v_r.id;
    update app.platform_coupon set current_uses = greatest(current_uses - 1, 0), updated_at = clock_timestamp()
     where id = v_r.coupon_id;
    v_n := v_n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'restored', v_n);
end $$;

revoke all on function app.coupon_lookup(text) from public;
revoke all on function app.coupon_redeem(uuid, uuid, uuid, bigint, bigint, bigint) from public;
revoke all on function app.coupon_restore(uuid) from public;
grant execute on function app.coupon_lookup(text) to cobil_app;
grant execute on function app.coupon_redeem(uuid, uuid, uuid, bigint, bigint, bigint) to cobil_app;
grant execute on function app.coupon_restore(uuid) to cobil_app;
```
- 이 SQL 을 그대로 쓴다. 시험이 실패하면 SQL 을 고치기 전에 실패 메시지를 보고서에 적고, 고친 줄과 이유를 함께 적는다.

## §2 서버 모듈 `src/server/billing/coupons/couponStore.ts` (새 파일)
`import type { PoolClient, Client } from 'pg'` 로 `type Db = PoolClient | Client`. 아래 6개만 export 한다.
1. `export interface PlatformCouponRow` — 필드: `id: string; code: string; discount_type: 'FIXED_AMOUNT' | 'PERCENTAGE'; discount_amount_krw: number; discount_rate: number; applies: 'FIRST' | 'RECURRING'; modules: string[]; max_uses: number | null; current_uses: number; per_company_limit: number; valid_from: string; valid_to: string; status: 'ACTIVE' | 'DISABLED'`.
2. `export async function lookupCoupon(db: Db, code: string)` — `SELECT app.coupon_lookup($1::text) AS r`, `r.ok===false` 면 `{ ok: false, error: r.error }`, 아니면 `{ ok: true, coupon: r.coupon, companyActiveRedemptions: r.company_active_redemptions, isFirstPayment: r.is_first_payment }`. `discount_rate`·`discount_amount_krw` 는 `Number(...)` 로 바꿔 담는다.
3. `export function toCalculatorCoupon(row: PlatformCouponRow): Coupon` — `Coupon` 은 `src/lib/billing/coupons/types.ts` 에서 type import. 대응: `code=row.code`, `type = row.discount_type === 'FIXED_AMOUNT' ? 'AMOUNT' : 'PERCENT'`, `value = FIXED 면 row.discount_amount_krw, 아니면 row.discount_rate`, `applies=row.applies`, `modules=row.modules`, `max_redemptions = row.max_uses ?? 0`, `redemption_count=row.current_uses`, `per_company_limit=row.per_company_limit`, `starts_at=row.valid_from`, `ends_at=row.valid_to`, `active = row.status === 'ACTIVE'`.
4. `export async function evaluateCoupon(db: Db, input: { code: string; baseAmount: number; selectedModules?: Record<string, boolean>; modulePrices?: Record<string, number>; activeModules?: Record<string, unknown>; now?: Date })` — lookupCoupon 실패면 `{ valid: false, errorCode: error, discountAmount: 0, finalAmount: input.baseAmount }`. 성공이면 `calculateCouponDiscount({ ...input, coupon: toCalculatorCoupon(coupon), companyRedemptionCount: companyActiveRedemptions, isFirstPayment })`(`src/lib/billing/coupons/couponCalculator.ts` 에서 import) 결과의 `valid, errorCode, discountAmount, finalAmount` 에 `couponId: coupon.id` 를 더해 반환. 오류 문구 정규화(`normalizeCouponError`)는 하지 않는다 — 라우트에서 할 일(PGR82).
5. `export async function redeemCoupon(db: Db, a: { couponId: string; invoiceId: string; paymentId: string | null; discountKrw: number; originalKrw: number; finalKrw: number })` — 세 금액이 `Number.isSafeInteger` 가 아니면 SQL 을 부르지 않고 `{ ok: false, error: 'COUPON_AMOUNT_INVALID' }`. SQL: `SELECT app.coupon_redeem($1::uuid, $2::uuid, $3::uuid, $4::bigint, $5::bigint, $6::bigint) AS r`, 금액은 `String(n)` 으로 넘긴다. 성공 반환 `{ ok: true, alreadyRedeemed: r.already_redeemed, redemptionId: r.redemption_id, status: r.status }`, 실패 `{ ok: false, error: r.error }`.
6. `export async function restoreCoupon(db: Db, invoiceId: string)` — `SELECT app.coupon_restore($1::uuid) AS r`, 성공 `{ ok: true, restored: r.restored }`, 실패 `{ ok: false, error: r.error }`.
- 트랜잭션(BEGIN/COMMIT)·begin_request 는 이 모듈에서 하지 않는다. 호출하는 쪽이 이미 연 트랜잭션 안에서 부른다.
- 반환 타입은 `{ ok: true; ... } | { ok: false; error: string }` 판별 유니온으로 이름 붙여 export 해도 된다(위 6개에 더해 type 만 허용).

## §3 단위 시험 `src/server/billing/coupons/couponStore.test.ts` (새 파일)
가짜 db `{ query: vi.fn() }` 로:
- U1 `'toCalculatorCoupon: 정액은 AMOUNT 와 원 금액, 정률은 PERCENT 와 비율'` — FIXED_AMOUNT 5000 → `type='AMOUNT'`, `value=5000`; PERCENTAGE 12.5 → `type='PERCENT'`, `value=12.5`.
- U2 `'toCalculatorCoupon: max_uses null 은 0(무제한), DISABLED 는 active=false'`.
- U3 `'redeemCoupon: 금액을 문자열로 넘기고 snake 결과를 camel 로 바꾼다'` — `query` 두 번째 인자 `[couponId, invoiceId, paymentId, '20000', '100000', '80000']`, 반환 `{ ok: true, alreadyRedeemed: false, redemptionId: 'r1', status: 'ACTIVE' }`.
- U4 `'redeemCoupon: 안전 정수가 아닌 금액은 SQL 을 부르지 않는다'` — `discountKrw: 1.5` → `error='COUPON_AMOUNT_INVALID'`, `query` 호출 0회.
- U5 `'evaluateCoupon: 조회 실패는 할인 0, 최종 금액 = 기준 금액'` — `r = { ok: false, error: 'COUPON_NOT_FOUND' }`.
- U6 `'restoreCoupon: 실패 코드를 그대로 돌려준다'` — `r = { ok: false, error: 'CONTEXT_REQUIRED' }`.

## §4 범위 밖 (다음 조각 — 이번에 하지 마라)
- 견적·결제 준비에 쿠폰 칸 연결(PGR82), applyPaid 에서 redeemCoupon 호출(PGR83), 환불에서 restoreCoupon 호출, 관리자 앱 쿠폰 화면 전환, Firestore 쿠폰 1회 이관, 옛 경로 차단.
- 기록만: Firestore 에서 옮겨 올 회사의 옛 결제는 app.payment 에 없으므로, 이관 전까지는 그 회사가 첫 결제로 판정된다. 이관 조각에서 다룬다.

## 완료
- verify 전체 exit 0.
- `REPORT_PGR81-COUPONSTORE.md`: §0 실패 기록(수정 전 실패 메시지), 각 § 변경 파일:줄, PG 시험 C1~C18·단위 U1~U6 결과 숫자, SQL 을 고쳤다면 고친 줄과 이유, 남은 막음(없으면 "없음").
- 커밋 1개: `feat(billing): PGR81 플랫폼 전역 쿠폰 저장소와 사용 기록·복원 함수`

## 금지
- 기존 시험 단언 삭제·완화·skip, 기대값 변경 금지(tests_checked 목록).
- `db/migrations/0001`~`0064` 수정 금지. `app.coupon` 표 변경 금지.
- `src/lib/billing/coupons/couponCalculator.ts:66`·`types.ts:4-19` 수정 금지 — 그대로 import 만 한다. 계산 규칙을 couponStore.ts 에 다시 쓰지 마라.
- 새 파일에서 firebase·firebase-admin·Firestore import 금지.
- `row_security`, `BYPASSRLS`, `set_config('app.` 를 새 코드에 쓰지 마라. couponStore.ts 를 postgres 접속으로 부르는 경로를 만들지 마라.
- `src/server/billing/quote.ts`, `payments/*`, `autopay/*`, 라우트, 관리자 앱 파일 수정 금지(owns 밖).
- 오류를 503 으로 바꾸거나 함수가 예외를 던지게 바꾸지 마라(jsonb `{ok:false,error}` 로 돌려준다).
