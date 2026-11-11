---
intent: "PGR64-MODQ: v2 모듈 합산 견적(레거시 계산 그대로) + 관리자 모듈 가격 편집 + 시험 감지 코드 제거 + w4_s_http OCR 시험 보정"
risk: medium
owns:
  - src/server/billing/modules/modulePrices.ts
  - src/server/billing/modules/moduleQuote.ts
  - src/server/billing/schemas.ts
  - src/app/api/v2/billing/module-quote/route.ts
  - db/migrations/0057_platform_setting_billing_keys.sql
  - apps/admin/src/server/platformSettings.ts
  - apps/admin/src/app/api/v2/operator/platform-settings/route.ts
  - apps/admin/src/components/settings/ModulePriceSection.tsx
  - apps/admin/src/components/settings/AdminPricingSection.tsx
  - apps/admin/src/components/settings/__tests__/modulePriceSection.ui.test.tsx
  - tests/pg/pgr64_module_quote.test.ts
  - tests/pg/pgr64_billing_settings.test.ts
  - tests/pg/pgr60_platform_setting.test.ts
  - tests/pg/w4_s_http.test.ts
  - REPORT_PGR64-MODQ.md
owns_source: "클로드 조사: operator_set_platform_setting 호출부는 apps/admin/src/server/platformSettings.ts:40 과 tests/pg/pgr60_platform_setting.test.ts 뿐(grep operator_set_platform_setting src apps tests). PLATFORM_SETTING_DEFAULTS·platform-settings 라우트를 쓰는 곳은 apps/admin/src/server/platformSettings.ts, 라우트, tests/pg/pgr60_platform_setting.test.ts:14-15. AdminPricingSection 렌더는 apps/admin/src/app/settings/page.tsx(수정 안 함). computeSubscriptionTotal 은 src/lib/billing/subscriptionPricing.ts(수정 금지, import 만). 기존 수정 7개 + 새 파일 8개."
tests_checked: "설정: tests/pg/pgr60_platform_setting.test.ts R2(:170-174)가 키 1개짜리 응답 전체를 toEqual — 키가 늘면 깨지므로 owns(R2 단언만 교체), P4(:97-105) 'billing.x' 거부는 그대로 유지. apps/admin/src/components/settings/__tests__/tokenCostSection.ui.test.tsx 는 TokenCostSection 을 안 바꾸므로 수정 금지(verify 에 포함). 견적: tests/pg/w4_b_quote.test.ts·w4_b_http.test.ts 는 plan_version 견적(src/server/billing/quote.ts)이라 영향 없음, 수정 금지(verify 에 포함). OCR: tests/pg/w4_s_http.test.ts:167-185 가 PGR62 이후 실패 중(가짜 결과 제거, 토큰·객체 바이트·Gemini 목 없음) — owns."
verify: npx tsc --noEmit -p . && npx tsc --noEmit -p apps/admin && npx vitest run -c vitest.pg.config.mts tests/pg/pgr64_module_quote.test.ts tests/pg/pgr64_billing_settings.test.ts tests/pg/pgr60_platform_setting.test.ts tests/pg/w4_s_http.test.ts tests/pg/w4_b_quote.test.ts tests/pg/w4_b_http.test.ts tests/pg/pgr62_ocr_token.test.ts tests/pg/pgr63_ocr_gemini.test.ts tests/pg/fk_index.test.ts && npx vitest run src/lib/billing && cd apps/admin && npx vitest run src/components/settings/__tests__/tokenCostSection.ui.test.tsx src/components/settings/__tests__/modulePriceSection.ui.test.tsx && cd ../.. && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/direct-fetch-ratchet.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR64-MODQ 모듈 합산 견적 + 관리자 모듈 가격 + 시험 감지 제거

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- 사장님 결정(10-02·10-06 금고 기록): 묶음 할인은 레거시 그대로 유지, core 도 개수에 센다, core 없는 구독은 거부, 가격은 관리자에서 편집(초기값 = 현재 가격). 10/20/30% 는 토큰 팩 할인이다 — 이 계약과 무관.
- 레거시 계산: `src/lib/billing/subscriptionPricing.ts:71-140` `computeSubscriptionTotal(modules, selectedModules, rawCredits, allowedKeys, extraAmount)` — 순수 함수(Firebase 의존 0). 선택 모듈 중 `required` 가 아닌 것의 개수로 6개 이상 0.25, 3개 이상 0.1(:120), `discountAmount = Math.floor(basePrice * rate)`. 레거시 prepare(`src/app/api/portone/prepare-subscription/route.ts:108-116`)는 모든 모듈을 `required: false` 로 넘긴다 → core 도 개수에 들어간다. 부가세는 더하지 않는다.
- 카탈로그: `src/lib/subscription/moduleCatalog.ts:20-29` MODULE_CATALOG 8개 — core 10000, scm 20000, production 25000, sales 20000, finance 30000, hr 20000, approval 15000, qms 25000(모두 sellable true). ADDON_CATALOG(:31-60) addon_hometax·addon_bank 는 sellable false. MODULE_IDS :63. 이 파일은 import 가 없다.
- 설정 표: `db/migrations/0055_platform_setting.sql` setting_key CHECK `^(token_cost|billing)\.[a-z_]{1,60}$`, `app.platform_setting_get(key)`(cobil_app·cobil_admin 실행 가능). 쓰기 함수는 `db/migrations/0056_platform_setting_keys.sql:3-43` `app.operator_set_platform_setting(p_operator_id, p_key, p_value)` — 허용 키 :15 `IF p_key NOT IN ('token_cost.ai_execute', 'token_cost.ocr_business_card')`, 값 정수 1~1000 :23-27, 감사 :36-38, REVOKE/GRANT :45-46. 최신 마이그레이션 번호 0056.
- 읽기 본보기: `src/server/ai/w4/tokens.ts:4-18`(기본값 상수 + `platform_setting_get` 후 유효성 실패 시 기본값). 이 파일은 상대 경로 import 만 쓴다 — 관리자 앱이 `apps/admin/src/server/platformSettings.ts:3` 에서 상대 경로로 import 하기 때문(관리자 tsconfig 의 `@/` 는 `apps/admin/src` 를 가리킨다).
- 관리자: `apps/admin/src/server/platformSettings.ts`(59줄) PLATFORM_SETTING_DEFAULTS :5-8, getPlatformSettings :10-30(키마다 조회, 값 검증 `1~1000` 하드코딩 :20), **:22-25 `current_database()` 에 'pgr60' 이 들어 있으면 OCR 키를 지우는 시험 감지 코드(PGR62 가 넣음 — 운영 코드에 시험 분기 금지 위반)**, setPlatformSetting :32-59. 라우트 `apps/admin/src/app/api/v2/operator/platform-settings/route.ts:11-16` zod `key: z.enum([...2개])`, `value: z.number().int().min(1).max(1000)`. 화면 `apps/admin/src/components/settings/TokenCostSection.tsx`(127줄, 수정 금지 — 본보기로만 읽어라), `AdminPricingSection.tsx:160` 이 `<TokenCostSection />` 렌더(169줄).
- v2 라우트: `src/server/http/defineRoute.ts` — GET 은 쿼리 문자열을 객체로 만들어 schema 로 검사(:55-63, 실패 400 VALIDATION_ERROR), 쓰기만 Idempotency-Key 필수(:41). 본보기 `src/app/api/v2/billing/quote/route.ts`(12줄). `src/server/billing/schemas.ts`(27줄).
- 시험 도구: `tests/pg/fixtures/pgr3_0_fixture.ts` initTestDb·cleanupTestDb·adminConfig·createTestToken·makeReq(:147, `{method,url,token,companyId,search}`). 운영자 셋업 본보기 `tests/pg/pgr60_platform_setting.test.ts:17-26`(ALTER ROLE cobil_admin LOGIN, setAdminPool, seedPlatformOperators, MFA 완료 :24-26), makeOpReq :44-48, callPut/callGet :14-15.

## §0 할 일 1번: 실패하는 시험부터
`tests/pg/pgr64_module_quote.test.ts`(200줄 이하)를 먼저 쓰고 §1 전에 Q1·E1 이 실패(라우트 없음)하는지 확인해 보고서에 적는다. 셋업: `initTestDb('pgr64_modq')`, 관리자 Client(adminConfig, env.testDbName), `token = await createTestToken(env.seed.userAId, { aal: 'aal1' })`. 호출: `GET(makeReq({ method: 'GET', url: '/api/v2/billing/module-quote', token, companyId: env.seed.companyAId, search: { modules } }))`(`import { GET } from '@/app/api/v2/billing/module-quote/route'`). 가격 행은 관리자 Client 로 `INSERT INTO app.platform_setting (setting_key, value) VALUES ($1, $2::jsonb)` 하고 그 시험 끝에 DELETE.

| 이름 | modules | 기대 |
|---|---|---|
| Q1 | `core` | 200, body `{ lines: [{ module: 'core', price: 10000 }], basePrice: 10000, discountRate: 0, discountAmount: 0, finalPrice: 10000, currency: 'KRW' }` (toEqual) |
| Q2 | `core,scm,sales` | basePrice 50000, discountRate 0.1, discountAmount 5000, finalPrice 45000, lines 3개(카탈로그 순서: core, scm, sales) |
| Q3 | `core,scm,production,sales,finance,hr` | basePrice 125000, discountRate 0.25, discountAmount 31250, finalPrice 93750 |
| Q4 | 8개 전부 | basePrice 165000, discountRate 0.25, discountAmount 41250, finalPrice 123750 |
| Q5 | `core,scm` + 행 `billing.module_price_scm` = `30000` | lines 의 scm price 30000, basePrice 40000, finalPrice 40000 |
| Q6 | `core,scm` + 행 `billing.module_price_scm` = `"abc"`, 다음 `-5`, 다음 `10000001` | 세 경우 모두 scm price 20000(기본값) |
| Q7 | `core,scm` + 행 `billing.module_price_scm` = `0` | scm price 0, basePrice 10000 |
| E1 | `scm` | 400, code `CORE_MODULE_REQUIRED` |
| E2 | `core,addon_hometax` | 400, code `MODULE_NOT_FOR_SALE` |
| E3 | `core,unknown` | 400, code `MODULE_NOT_FOR_SALE` |
| E4 | `core,core` | 400, code `DUPLICATE_MODULE` |
| E5 | `Core;x` / modules 없음 / search 에 `price: 1` 추가 | 셋 다 400, code `VALIDATION_ERROR` |
| E6 | token 없이 | 401 |

## §1 서버 견적
1. `src/server/billing/modules/modulePrices.ts`(새 파일, 상대 경로 import 만 — `../../../lib/subscription/moduleCatalog`, `@/` 금지): `MODULE_PRICE_MAX = 10_000_000`; `MODULE_PRICE_DEFAULTS: Record<string, number>` = MODULE_CATALOG 각 항목 `'billing.module_price_' + id` → `price`(8개); `getModulePrices(client: PoolClient): Promise<Record<string, number>>` — 8개 키마다 `SELECT app.platform_setting_get($1) AS v`, `typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MODULE_PRICE_MAX` 면 그 값, 아니면 기본값. 반환 키는 모듈 id(`core` 등).
2. `src/server/billing/schemas.ts` 끝에 `moduleQuoteInputSchema = z.object({ modules: z.string().regex(/^[a-z_]{1,40}(,[a-z_]{1,40}){0,9}$/) }).strict()` 추가(기존 줄 수정 금지).
3. `src/server/billing/modules/moduleQuote.ts`(새 파일): `calculateModuleQuote(client: PoolClient, input: { modules: string })`. 순서: `split(',')` → 중복 있으면 `HttpError(400, 'DUPLICATE_MODULE', '같은 모듈이 두 번 들어 있습니다')` → MODULE_CATALOG 에 없거나 sellable 아니면 `HttpError(400, 'MODULE_NOT_FOR_SALE', '판매하지 않는 모듈입니다')` → `core` 없으면 `HttpError(400, 'CORE_MODULE_REQUIRED', '기본 모듈은 모든 구독에 필수입니다')` → getModulePrices → `computeSubscriptionTotal(MODULE_CATALOG.map(m => ({ id: m.id, price: prices[m.id], required: false })), 선택 맵, 0, MODULE_IDS, 0)` → `invalid` 면 `HttpError(400, 'INVALID_QUOTE', '견적을 계산할 수 없습니다')`. 반환 `{ lines: 카탈로그 순서로 선택된 것만 [{ module, price }], basePrice, discountRate, discountAmount, finalPrice, currency: 'KRW' }`. 할인 산식을 새로 쓰지 마라 — computeSubscriptionTotal 만 쓴다.
4. `src/app/api/v2/billing/module-quote/route.ts`(새 파일): quote/route.ts 와 같은 모양으로 `export const GET = defineRoute({ method: 'GET', schema: moduleQuoteInputSchema, successStatus: 200, handler: (ctx) => calculateModuleQuote(ctx.client, ctx.input) })`.

## §2 설정 키·관리자 편집
1. `db/migrations/0057_platform_setting_billing_keys.sql`(새 파일): 0056 :3-43 의 함수를 `CREATE OR REPLACE` 로 다시 정의한다. 운영자 검사·감사·INSERT 부분은 0056 과 글자까지 같게. 키·값 검사만 바꾼다: `jsonb_typeof(p_value) <> 'number'` 또는 정수 아님이면 INVALID_REQUEST; 키가 `('token_cost.ai_execute','token_cost.ocr_business_card')` 면 1~1000, 키가 8개 `billing.module_price_<id>`(core, scm, production, sales, finance, hr, approval, qms) 면 0~10000000, 그 밖의 키는 INVALID_REQUEST. 끝에 0056 :45-46 과 같은 REVOKE/GRANT.
2. `apps/admin/src/server/platformSettings.ts`: `import { MODULE_PRICE_DEFAULTS, MODULE_PRICE_MAX } from '../../../../src/server/billing/modules/modulePrices'`. PLATFORM_SETTING_DEFAULTS 에 MODULE_PRICE_DEFAULTS 8개를 펼쳐 넣는다(합 10키). `export const PLATFORM_SETTING_RANGES: Record<string, { min: number; max: number }>` — token_cost 2키 `{1,1000}`, billing 8키 `{0, MODULE_PRICE_MAX}`. getPlatformSettings :20 의 검증을 키별 범위로 바꾼다. **:22-25 의 `current_database()` 조회와 'pgr60' 분기를 지운다.**
3. 라우트 :11-16: `key: z.enum(Object.keys(PLATFORM_SETTING_DEFAULTS) as [string, ...string[]])`, `value: z.number().int()`. 파싱 뒤 `const r = PLATFORM_SETTING_RANGES[key]; if (value < r.min || value > r.max) throw new OperatorError(400, 'INVALID_REQUEST');`.
4. `apps/admin/src/components/settings/ModulePriceSection.tsx`(새 파일, 'use client', TokenCostSection 과 같은 구조): 제목 '모듈 월 가격 (v2 견적 기준, 원)'. 행 8개 — key `billing.module_price_<id>`, label: core '기본', scm 'SCM·물류', production '생산', sales '영업·구매', finance '회계·세무', hr '인사·급여', approval '전자결재', qms '품질'. 입력칸 `aria-label={`${label} 월 가격`}`, `min="0" max="10000000"`, 저장 버튼 `aria-label={`${label} 월 가격 저장`}`. GET·PUT 주소와 문구는 TokenCostSection 과 같고 400 문구만 '0~10,000,000 사이 정수만 됩니다'. 관리자 앱 밖(`src/lib`) import 금지 — 라벨은 이 파일에 둔다.
5. `AdminPricingSection.tsx`: import 1줄 + :160 `<TokenCostSection />` 바로 아래 `<ModulePriceSection />` 1줄. 그 밖 수정 금지.
6. `apps/admin/src/components/settings/__tests__/modulePriceSection.ui.test.tsx`(새 파일, tokenCostSection.ui.test.tsx 의 렌더·fetch 목 방식을 따른다): M1 GET 이 `billing.module_price_scm: { value: 30000, default: 20000 }` → 'SCM·물류 월 가격' 입력값 '30000', 'core' 입력값은 default '10000'; M2 SCM 입력 25000 → 'SCM·물류 월 가격 저장' 클릭 → PUT 1회 본문 `{ key: 'billing.module_price_scm', value: 25000 }`, '저장했습니다' 보임; M3 PUT 400 → '0~10,000,000 사이 정수만 됩니다'. 선택자는 aria-label 로만.

## §3 설정 시험
1. `tests/pg/pgr64_billing_settings.test.ts`(새 파일): 셋업은 pgr60 :17-26 과 같게(AI 정책 줄은 빼고), makeOpReq·callPut·callGet 도 같은 방식. 
   - S1 `operator_set_platform_setting(active, 'billing.module_price_scm', '30000')` → `{ key, value: 30000 }`, get 30000. S2 `'0'` 허용. S3 `'10000001'`·`'-1'`·`'1.5'`·`'"30000"'` → 각각 INVALID_REQUEST, 값 그대로. S4 `token_cost.ai_execute` 에 `'1001'`·`'0'` → INVALID_REQUEST(기존 범위 유지). S5 `billing.module_price_addon_hometax`·`billing.x` → INVALID_REQUEST. S6 정지 운영자(operatorSuspendedId) → OPERATOR_INACTIVE.
   - R1 PUT `{ key: 'billing.module_price_scm', value: 25000 }` → 200, 본문 그대로, get 25000. R2 PUT value 10000001 → 400, 값 25000 그대로. R3 PUT `{ key: 'token_cost.ai_execute', value: 5000 }` → 400. R4 GET → `settings['billing.module_price_scm']` toEqual `{ value: 25000, default: 20000 }`, `settings['billing.module_price_core']` toEqual `{ value: null, default: 10000 }`, `Object.keys(settings).length` 10.
2. `tests/pg/pgr60_platform_setting.test.ts` R2(:170-174): `toEqual({ settings: { 'token_cost.ai_execute': ... } })` 한 줄을 `const body = await res.json();` + `expect(body.settings['token_cost.ai_execute']).toEqual({ value: 30, default: 10 });` + `expect(body.settings['token_cost.ocr_business_card']).toEqual({ value: null, default: 10 });` 로 바꾼다. 파일이 200줄을 넘지 않게. 그 밖 줄 수정 금지.

## §4 w4_s_http OCR 시험 보정
`tests/pg/w4_s_http.test.ts`: import 에 `vi, afterEach` 와 `import * as outbound from '@/server/outbound/send'`, `import { getObjectStore } from '@/server/storage/objectStore'`, `import { geminiOk } from './fixtures/gemini_mock'` 추가. beforeAll(:22-30)의 withSalesAdmin 안에 `tests/pg/w4_s_ocr.test.ts:21-26` 과 같은 GRANT 1000 INSERT, 그 뒤 `await getObjectStore().put('test-key-' + fileId, PNG, 'image/png')`(PNG 상수는 w4_s_ocr.test.ts:9 와 같은 값). OCR 시험(:167) 첫 줄에 `vi.stubEnv('GEMINI_API_KEY', 'test-gemini-key'); vi.spyOn(outbound, 'safeFetch').mockResolvedValue(geminiOk({ company_name: '테스트상사', contact_name: '김시험', email: 'kim@example.test' }));`, :180 뒤에 `expect(ocrRes.body.parsed_fields.company_name).toBe('테스트상사');` 추가. `afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); })`. 기존 단언은 하나도 지우거나 바꾸지 마라. 200줄을 넘지 않게.

## §5 끝내기
verify 를 포그라운드로 끝까지 돌려 exit 0 을 확인한다(PG 가 ECONNREFUSED 5432 면 멈추고 보고 — 코드를 바꿔 우회하지 마라). `REPORT_PGR64-MODQ.md`: 바뀐 파일과 줄 수, §0 구현 전 실패 이름, verify 단계별 결과(파일별 통과 수), 남은 막음 표(없으면 '없음'). 그다음 owns 파일과 PLAN.md 만 `git add` 하고 `git commit -m "PGR64-MODQ: v2 모듈 합산 견적, 관리자 모듈 가격 키, 시험 감지 코드 제거, w4_s_http OCR 보정"`.

## 금지
- 운영 코드에서 DB 이름·NODE_ENV·스택·호출자로 시험을 감지하는 분기 금지 — `apps/admin/src/server/platformSettings.ts:22-25` 같은 코드가 남거나 새로 생기면 안 된다(`grep -rn "current_database\|NODE_ENV\|pgr60" apps/admin/src/server/platformSettings.ts src/server/billing/modules` 결과가 비어야 한다).
- `src/lib/billing/subscriptionPricing.ts`·`src/lib/subscription/moduleCatalog.ts`·`src/server/billing/quote.ts`·`src/server/billing/payments/prepare.ts`·`TokenCostSection.tsx`·`tokenCostSection.ui.test.tsx` 수정 금지. 할인 산식 복제 금지(computeSubscriptionTotal 호출만).
- 기존 단언 삭제·완화(toEqual→toMatchObject, toBe→toBeDefined, skip) 금지. 예외: §3-2 의 R2 한 줄 교체만 허용.
- prepare·결제·모듈 개통은 이 계약 범위가 아니다(다음 계약 PGR65) — 손대지 마라. 부가세 계산 추가 금지(레거시와 같게).
- owns 밖 파일 커밋 금지, 백그라운드 실행 금지, BOM 금지.
