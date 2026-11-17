---
intent: "PGR88A-SETTINGS: 운영자가 관리자 앱에서 v2 결제 확장 플래그(billing.checkout_extended, 참/거짓)와 추가 좌석 단가(billing.extra_seat_price, 정수)를 감사 기록과 함께 켜고 끌 수 있게 하고, v2 견적·결제 준비에서 쿠폰 코드를 넣은 요청에 사용자별 분당 10회 제한을 건다(옛 Firestore 경로 checkCouponRateLimit 과 같은 기준). 화면 전환은 PGR88B"
risk: high
base: "db59c2dc"
owns:
  - db/migrations/0067_platform_setting_flags.sql
  - apps/admin/src/server/platformSettings.ts
  - apps/admin/src/app/api/v2/operator/platform-settings/route.ts
  - src/server/billing/coupons/couponRateLimit.ts
  - src/app/api/v2/billing/quote/route.ts
  - src/app/api/v2/billing/payments/prepare/route.ts
  - tests/pg/pgr88a_settings_ratelimit.test.ts
  - REPORT_PGR88A-SETTINGS.md
owns_source: "클로드 조사(rebuild/pgr35-all db59c2dc, 사실 원문 A:/lanes/_drafts/PGR88-UISWITCH/FACTS.md §4·§5). 0062:305-369 함수 재정의는 새 마이그레이션 0067 하나, 관리자 앱은 platformSettings.ts·platform-settings/route.ts 둘, v2 라우트는 quote/route.ts·payments/prepare/route.ts 둘, 새 도우미 couponRateLimit.ts 하나. defineRoute.ts·rateLimit.ts·0062 는 읽기만 한다."
tests_checked:
  - "operator_set_platform_setting 을 단언하는 시험은 tests/pg/pgr60_platform_setting.test.ts(P3 :84-95 '\"10\"' 문자열 거부, P4 :97-105 모르는 키 거부, R2 :170-176 settings 키별 toEqual, R3 :178-186 라우트 400)와 tests/pg/pgr64_billing_settings.test.ts(S1~S6, S5 :105-118 addon 가격 키 거부) — 둘 다 verify 에 넣어 수정 없이 통과해야 한다. 관리자 화면 시험 apps/admin/src/components/settings/__tests__/modulePriceSection.ui.test.tsx·tokenCostSection.ui.test.tsx 는 fetch 를 흉내 내므로 GET 응답에 새 최상위 키가 생겨도 영향 없음(그래도 verify 에 넣는다). 견적·결제 준비 라우트를 부르는 시험 w4_b_quote·w4_bs1_payment·pgr64_module_quote·pgr65a_module_purchase·pgr82_quote_extended 도 verify 에 넣는다"
verify: npx tsc --noEmit -p . && npx tsc --noEmit -p apps/admin/tsconfig.json && npm run typecheck:strict && npx vitest run src/server/billing apps/admin/src/components/settings && npx vitest run -c vitest.pg.config.mts tests/pg/pgr88a_settings_ratelimit.test.ts tests/pg/pgr60_platform_setting.test.ts tests/pg/pgr64_billing_settings.test.ts tests/pg/pgr82_quote_extended.test.ts tests/pg/w4_b_quote.test.ts tests/pg/w4_bs1_payment.test.ts tests/pg/pgr64_module_quote.test.ts tests/pg/pgr65a_module_purchase.test.ts && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && node scripts/harness/firebase-ratchet.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR88A-SETTINGS — 결제 확장 플래그·좌석 단가 운영자 설정 + v2 쿠폰 요청 제한

## 확정 사실 (원문 A:/lanes/_drafts/PGR88-UISWITCH/FACTS.md §4·§5, 줄 번호는 rebuild/pgr35-all 62592145 기준)

- 쓰기 함수 `app.operator_set_platform_setting(uuid,text,jsonb)` 최신 정의는 db/migrations/0062_token_purchase.sql:305-375. :318-320 이 `jsonb_typeof(p_value) <> 'number'` 면 모든 키를 거부하고(불리언 불가), :322-324 정수 검사, :326-352 키 화이트리스트(나머지 `else` → `INVALID_REQUEST`), :354-359 upsert, :361-363 `record_operator_audit(..., 'PLATFORM_SETTING_SET', true)`, :368-369 `revoke all ... from public; grant execute ... to cobil_admin`. 그래서 지금은 `billing.checkout_extended`·`billing.extra_seat_price` 를 운영자가 설정할 수 없다.
- PGR82 는 `billing.checkout_extended` 를 `app.platform_setting_get` 값이 `true`(jsonb 불리언)일 때만 켠 것으로 보고, `billing.extra_seat_price` 는 정수 1~10,000,000 일 때만 판매가로 본다(quoteExtras.ts).
- 관리자 앱: apps/admin/src/server/platformSettings.ts:6-10 `PLATFORM_SETTING_DEFAULTS: Record<string, number>`, :12-18 범위, :20-38 `getPlatformSettings`(정수·범위 안만 값 인정 :31), :40-66 `setPlatformSetting(session, key, value: number)` → SQL 함수 호출(`JSON.stringify(value)` :51) 과 오류 매핑. 라우트 apps/admin/src/app/api/v2/operator/platform-settings/route.ts:16-21 본문 스키마 `key: z.enum(숫자 키)`, `value: z.number().int()`, `.strict()`; PUT :36-59 는 :46-49 범위 검사 뒤 `setPlatformSetting`.
- v2 라우트: src/app/api/v2/billing/quote/route.ts:5-12, src/app/api/v2/billing/payments/prepare/route.ts:5-14 둘 다 `defineRoute`. 두 라우트 모두 POST 라 Idempotency-Key 가 필수다(defineRoute.ts:39-41). `beforeTx` 는 인증·권한·멱등 재요청 확인을 마친 뒤, 본 트랜잭션 밖에서 부른다(defineRoute.ts:115-141) — 같은 키 재요청은 :136 에서 캐시 응답으로 끝나 `beforeTx` 를 부르지 않는다. 외부 저장소(레디스) 호출은 이 자리에서 하라는 주석이 :116 에 있다.
- 레이트리밋 유틸: src/lib/rateLimit.ts:52-88 `checkRateLimit(key, limit, windowSec)` — Upstash 가 없으면 비운영은 프로세스 메모리(:33-50, `clearInMemoryStore` :29), 운영(`VERCEL_ENV==='production'`)은 거부(:60-64, :83-85). 옛 쿠폰 제한은 src/lib/billing/coupons/couponErrorNormalize.ts:33-36 `checkRateLimit('portone_coupon_limit_'+uid, 10, 60)`, 거부 응답은 429 `TOO_MANY_REQUESTS` `'요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.'`(coupon-preview/route.ts:31-37).
- 쿠폰이 있는 요청만 handler 안(트랜잭션 안)에서 레디스를 한 번 부른다 — 트랜잭션이 그만큼 길어지지만 쿠폰 요청에 한정된다(ponytail: 느려지면 defineRoute 에 조건부 beforeTx 를 따로 계약).
- `HttpError(status, code, message)` 는 src/server/http/errors.ts:1-11, defineRoute.ts:169-171 이 그대로 응답으로 바꾼다.

## 할 일

### §0 실패하는 시험 먼저

`tests/pg/pgr88a_settings_ratelimit.test.ts` 를 새로 만든다. 운영자 준비부는 tests/pg/pgr60_platform_setting.test.ts:11-31(initTestDb·adminClient·`ALTER ROLE cobil_admin LOGIN`·`setAdminPool`·`seedPlatformOperators`·TOTP·`complete_operator_mfa`)과 :43-47 `makeOpReq` 를 그대로 따른다(AI 정책·outbound 흉내는 빼도 된다). 견적·결제 준비 준비부는 tests/pg/pgr82_quote_extended.test.ts 의 beforeAll(`seedBillingForCompany`·`TEST_ENV`·`grantPayment`·`makeReq`)을 그대로 따른다. `initTestDb('pgr88a_cfg')`. beforeAll 에서 `delete process.env.UPSTASH_REDIS_REST_URL; delete process.env.UPSTASH_REDIS_REST_TOKEN; delete process.env.VERCEL_ENV;`, beforeEach 에서 `clearInMemoryStore()`(from '@/lib/rateLimit').

| 시험 이름 | 입력 | 기대 |
|---|---|---|
| A1 `'운영자가 결제 확장 플래그를 켜고 끈다'` | `SELECT app.operator_set_platform_setting($1,'billing.checkout_extended','true'::jsonb)` 뒤 `'false'::jsonb` | 각각 뒤 `platform_setting_get('billing.checkout_extended')` 가 `true`, `false` |
| A2 `'플래그에 숫자·문자열은 거부'` | 값 `'1'`, `'"true"'`, `'null'` | 셋 다 `INVALID_REQUEST`, 값 그대로 |
| A3 `'추가 좌석 단가는 정수 1~10,000,000'` | `'5000'` 허용 → get 5000; `'0'`, `'10000001'`, `'2.5'`, `'true'` | 거부 넷 다 `INVALID_REQUEST`, 값 5000 그대로 |
| A4 `'기존 숫자 키에 불리언은 거부'` | `token_cost.ai_execute`·`billing.module_price_scm` 에 `'true'` | 둘 다 `INVALID_REQUEST` |
| A5 `'설정할 때마다 감사 기록이 남는다'` | 이 시험 안에서 직접: 전 건수 → `operator_set_platform_setting(..,'billing.checkout_extended','true')` → `(..,'billing.extra_seat_price','6000')` → 후 건수. 건수는 `SELECT count(*)::int FROM app.operator_audit WHERE action='PLATFORM_SETTING_SET'`(표는 db/migrations/0035_operator_audit.sql:2-9 `app.operator_audit`, 열 이름은 그 정의대로; 0034 의 `operator_audit_event` 아님) | 정확히 2 증가 |
| A6 `'관리자 라우트로 플래그와 단가를 설정하고 조회'` | `PUT {key:'billing.checkout_extended', value:true}`, `PUT {key:'billing.extra_seat_price', value:5000}`, `GET` | PUT 둘 다 200; GET `body.flags['billing.checkout_extended']` `toEqual({ value: true, default: false })`, `body.settings['billing.extra_seat_price']` `toEqual({ value: 5000, default: 0 })` |
| A7 `'관리자 라우트 본문 형 검사'` | `PUT {key:'billing.checkout_extended', value:1}`, `{key:'token_cost.ai_execute', value:true}`, `{key:'billing.extra_seat_price', value:0}`, `{key:'billing.checkout_extended', value:true, extra:1}` | 넷 다 400 `INVALID_REQUEST`, DB 값 그대로 |
| B1 `'운영자가 켠 플래그로 쿠폰 견적이 열린다'` | A6 뒤(라우트로 켬) 회사 A 에 PGR82 시험과 같은 쿠폰 INSERT, 견적 `couponCode` | 200(`CHECKOUT_FIELD_NOT_ENABLED` 아님), `discountKrw` 있음 |
| B2 `'쿠폰 견적은 사용자별 분당 10회, 11번째는 429'` | 플래그 켬, 없는 코드 `'NOPE999'` 로 견적 11번(매번 다른 Idempotency-Key) | 1~10번은 400 `COUPON_INVALID`, 11번째 429, `error.code='TOO_MANY_REQUESTS'`, `error.message='요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.'` |
| B3 `'쿠폰 없는 견적은 제한하지 않는다'` | 이 시험 안에서 `exhaust()`(없는 코드 견적 10번, 매번 새 키 — 파일 상단 도우미) 뒤 같은 사용자의 쿠폰 없는 견적 3번 | 셋 다 200 |
| B4 `'제한에 걸린 결제 준비는 결제 행을 만들지 않는다'` | 이 시험 안에서 `exhaust()` 뒤 결제 준비 `couponCode:'NOPE999'` | 429, 호출 전후 `SELECT count(*)::int FROM app.payment WHERE company_id=$1` 같음 |
| B5 `'성공해 캐시된 멱등키 재요청은 횟수를 쓰지 않는다'` | 유효 쿠폰 견적 1번(키 K, 200) → 같은 키 K·같은 본문 15번 | 16번 모두 200(재요청은 캐시 응답이라 handler 를 타지 않는다) |
| B6 `'실패한 요청은 같은 키로 다시 보내도 횟수를 쓴다'` | 없는 코드 견적을 같은 키 K2 로 11번 | 1~10번 400 `COUPON_INVALID`, 11번째 429(실패는 롤백돼 캐시가 없다 — 쿠폰 코드 대입 방지 의도) |

§1~§3 전에 돌려 실패를 보고서에 적는다.

### §1 `db/migrations/0067_platform_setting_flags.sql`

`app.operator_set_platform_setting(uuid,text,jsonb)` 를 0062:305-369 를 그대로 복사해 `create or replace` 로 재정의하되 다음만 바꾼다:
1. `set search_path = pg_catalog, app, pg_temp`.
2. 운영자 확인(:311-316) 바로 뒤에 `if p_key = 'billing.checkout_extended' then if jsonb_typeof(p_value) <> 'boolean' then raise ... 'INVALID_REQUEST'; end if;` 를 두고, 그 `else` 안에 기존 숫자 검사(:318-324)와 키 화이트리스트(:326-352)를 그대로 넣는다.
3. 화이트리스트에 `elsif p_key = 'billing.extra_seat_price' then if (p_value::text::numeric < 1) or (p_value::text::numeric > 10000000) then raise ... 'INVALID_REQUEST'; end if;` 를 `billing.token_max_quantity` 분기 뒤에 더한다.
4. upsert·감사·반환(:354-366)은 그대로. 끝에 `revoke all ... from public; grant execute ... to cobil_admin;` 를 명시한다.

### §2 관리자 앱

`apps/admin/src/server/platformSettings.ts`:
- `PLATFORM_SETTING_DEFAULTS` 에 `'billing.extra_seat_price': 0` 을, `PLATFORM_SETTING_RANGES` 에 `'billing.extra_seat_price': { min: 1, max: 10000000 }` 를 더한다(0 = 미판매 표시용 기본값).
- `export const PLATFORM_FLAG_DEFAULTS: Record<string, boolean> = { 'billing.checkout_extended': false };`
- `getPlatformSettings` 반환에 `flags: Record<string, { value: boolean | null; default: boolean }>` 를 더한다(`typeof v === 'boolean' ? v : null`). 기존 `settings` 는 그대로.
- `setPlatformSetting` 의 `value` 형을 `number | boolean` 으로 넓힌다(본문 그대로, 반환 형도 같이).

`apps/admin/src/app/api/v2/operator/platform-settings/route.ts`:
- `putBodySchema` 를 `z.union([ z.object({ key: z.enum(숫자 키), value: z.number().int() }).strict(), z.object({ key: z.enum(Object.keys(PLATFORM_FLAG_DEFAULTS) as [string, ...string[]]), value: z.boolean() }).strict() ])` 로 바꾼다.
- 범위 검사(:46-49)는 `PLATFORM_SETTING_RANGES[key]` 조회까지 통째로 `if (typeof value === 'number') { ... }` 안에 넣는다(불리언 키는 범위 표에 없어 밖에 두면 400 이 된다).

### §3 v2 쿠폰 요청 제한

새 파일 `src/server/billing/coupons/couponRateLimit.ts`:
```ts
import { checkRateLimit } from '@/lib/rateLimit';
import { HttpError } from '@/server/http/errors';
export const COUPON_RATE_LIMIT = 10;
export const COUPON_RATE_WINDOW_SEC = 60;
export async function assertCouponRateLimit(ctx: { authUser: { id: string }; input: { couponCode?: string } }): Promise<void> {
  if (ctx.input?.couponCode === undefined) return;
  const r = await checkRateLimit(`v2_coupon_limit_${ctx.authUser.id}`, COUPON_RATE_LIMIT, COUPON_RATE_WINDOW_SEC);
  if (!r.success) throw new HttpError(429, 'TOO_MANY_REQUESTS', '요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.');
}
```
quote/route.ts:9-11 과 payments/prepare/route.ts:23-24 의 `handler` 첫 줄에 `await assertCouponRateLimit(ctx);` 를 더한다(prepare 는 화살표 식 본문을 블록으로 바꿔 `{ await assertCouponRateLimit(ctx); return preparePayment(...); }`). 다른 필드 그대로. `beforeTx` 를 쓰지 않는 이유: `beforeTx` 가 있으면 쿠폰 없는 요청까지 전부 `withHookSession`(defineRoute.ts:165, :181-197 — advisory lock, 트랜잭션 2번, `client.release(true)` 로 연결 폐기)으로 가서 일반 견적이 느려진다. handler 는 멱등 캐시 확인(defineRoute.ts:145-147) 뒤에 돌므로 성공해 캐시된 재요청은 횟수를 쓰지 않고, 레디스 횟수는 트랜잭션 롤백과 무관하게 남아 실패 요청도 센다(B5·B6).

### §4 보고서·커밋

`REPORT_PGR88A-SETTINGS.md`: §0 실패, 시험 이름별 결과, verify 꼬리, 줄 수, 남은 막음 표(관리자 화면 토글·단가 입력 — PGR88B, 옛 경로 키 `portone_coupon_limit_` 과 v2 키가 따로라 전환 기간에는 경로별 10회씩). 커밋: `feat(billing): PGR88A 결제 확장 플래그·좌석 단가 운영자 설정과 v2 쿠폰 요청 제한`.

## 금지

- `billing.checkout_extended` 를 숫자 1/0 이나 문자열로 저장하게 하지 마라 — PGR82 는 jsonb `true` 만 켠 것으로 본다.
- 기존 키의 범위·화이트리스트를 넓히거나 빼지 마라(pgr60 P3·P4, pgr64 S3~S5 가 고정한다). addon 가격 키(`billing.module_price_addon_*`)는 이번에도 거부.
- 감사 기록 실패 시 `AUDIT_UNAVAILABLE` 로 되돌리는 동작을 지우지 마라.
- 레이트리밋을 `calculateQuote`·`preparePayment` 안에 넣지 마라 — 자동갱신(renewal.ts)도 calculateQuote 를 부른다. `beforeTx` 로 붙이지도 마라(위 이유). `defineRoute.ts` 는 고치지 마라(owns 밖).
- 쿠폰 없는 요청에 제한을 걸지 마라. 운영에서 레디스가 없을 때 거부하는 `checkRateLimit` 동작(rateLimit.ts:60-64)을 우회하지 마라.
- 기존 시험 단언을 고치거나 지우거나 skip 하지 마라.
- 하네스·시험은 포그라운드로만 돌린다. 백그라운드로 띄우고 기다리지 마라. WSL PG 가 꺼져 있으면 `wsl -d Ubuntu -u root -- service postgresql start` 를 포그라운드로 한 번 부르고 다시 돌린다.
