---
intent: "PGR60-CFG — ① 운영자가 바꿀 수 있는 전역(플랫폼) 설정 표를 v2 에 만든다(0055) ② AI 호출 토큰 수를 코드 상수 대신 그 설정에서 읽는다(없으면 10) ③ 운영자 앱에 설정 조회·저장 라우트와 가격 화면 입력칸을 붙인다 ④ 묶음: 직원관리 지점 목록을 v2 /api/v2/me 로 읽고 옛 경로 폴백을 없앤다."
risk: high
attempt: 1
bundle: "§4 직원관리 지점 목록(useStaffManagement.ts 1파일 + 그 시험)은 1~2파일 소형 수정이라 단독 계약 금지 규칙에 따라 이 계약에 묶는다."
owns:
  - db/migrations/0055_platform_setting.sql
  - src/server/ai/w4/tokens.ts
  - src/server/ai/w4/execute.ts
  - src/server/ai/w4/outbound.test.ts
  - tests/pg/pgr60_platform_setting.test.ts
  - apps/admin/src/server/platformSettings.ts
  - apps/admin/src/app/api/v2/operator/platform-settings/route.ts
  - apps/admin/src/components/settings/TokenCostSection.tsx
  - apps/admin/src/components/settings/AdminPricingSection.tsx
  - apps/admin/src/components/settings/__tests__/tokenCostSection.ui.test.tsx
  - src/hooks/useStaffManagement.ts
  - src/components/staff/__tests__/staffManagement.ui.test.tsx
  - REPORT_PGR60-CFG.md
owns_source: "새 파일 7개(마이그레이션, PG 시험, 운영자 서버 함수, 운영자 라우트, 화면 섹션, 화면 시험, 보고서), 기존 수정 6개(tokens.ts 단가 읽기, execute.ts 호출 2줄, outbound.test.ts 목 분기 1개, AdminPricingSection.tsx 섹션 1줄 삽입, useStaffManagement.ts loadBranches, staffManagement.ui.test.tsx 목 교체)."
tests_checked: "AI 실행 경로 시험: tests/pg/pgr56_ai_token_debit.test.ts, tests/pg/w4_d_ai_boundary.test.ts, src/server/ai/w4/outbound.test.ts(client.query 를 SQL 문자열로 분기하는 목). 운영자 시험: tests/pg/w4_bs2_refund.test.ts(운영자 셋업 본보기), tests/pg/w4_ad_operator_audit.test.ts. 직원관리: src/components/staff/__tests__/staffManagement.ui.test.tsx. pgr56·w4_d_ai_boundary·w4_ad_operator_audit·w4_bs2_refund 는 수정하지 않는다."
verify: npx tsc --noEmit -p . && npx tsc --noEmit -p apps/admin && npx vitest run -c vitest.pg.config.mts tests/pg/pgr60_platform_setting.test.ts tests/pg/pgr56_ai_token_debit.test.ts tests/pg/w4_d_ai_boundary.test.ts tests/pg/w4_ad_operator_audit.test.ts tests/pg/w4_bs2_refund.test.ts && npx vitest run src/server/ai/w4/outbound.test.ts src/components/staff/__tests__/staffManagement.ui.test.tsx apps/admin/src/components/settings/__tests__/tokenCostSection.ui.test.tsx && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && npm run lint
open:
  - none
---
# PGR60-CFG 운영자 전역 설정(토큰 단가) + 직원관리 지점 목록 v2

## 사장님 결정 (11-12)
- AI 토큰 단가는 운영자(관리자) 화면에서 바꿀 수 있어야 한다. 값이 없으면 지금처럼 호출당 10.
- 토큰 단가는 앞으로 기능별(OCR·세금계산서 발행 등)로 늘어난다 → 설정 키를 `token_cost.<기능>` 형식으로 둔다. 이번 계약은 `token_cost.ai_execute` 하나만 실제로 읽고 쓴다.

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- v2 에 회사 무관 전역 설정 표가 없다(`app.company_setting` 은 회사별, `db/migrations/0001_init.sql:141-150`). 마지막 마이그레이션은 `db/migrations/0054_autopay.sql` → 새 파일 번호는 0055.
- 운영자 표 `app.platform_operator`(`db/migrations/0003_platform_auth.sql:4-16`, status 'ACTIVE'). 운영자 함수 본보기 `db/migrations/0052_refund_operator.sql:16-35`(SECURITY DEFINER, `SET search_path = app, pg_temp`, 운영자 ACTIVE 아니면 `RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'OPERATOR_INACTIVE'`). 감사 함수 `app.record_operator_audit(p_operator_id uuid, p_company_id uuid, p_action text, p_succeeded boolean) RETURNS boolean`(`db/migrations/0035_operator_audit.sql:31-58`, company_id NULL 허용, action 형식 `^[A-Z][A-Z0-9_]{0,79}$`), false 면 `AUDIT_UNAVAILABLE`(본보기 0052:67-69). 권한 본보기 0052:183-184(`REVOKE ALL ... FROM PUBLIC; GRANT EXECUTE ... TO cobil_admin`).
- 토큰 차감 `src/server/ai/w4/tokens.ts`: 상수 `AI_TOKENS_PER_CALL = 10`(:5), `lockAndAssertTokens(client, companyId): Promise<void>`(:7-19, 잔액 < 상수면 402 INSUFFICIENT_TOKENS), `debitAiTokens(client, companyId, memberId, interactionId)`(:21-31, amount = -상수). 호출부는 `src/server/ai/w4/execute.ts:35`(lockAndAssertTokens)와 `:107`(debitAiTokens) 두 곳뿐. 다른 사용처 없음.
- `src/server/ai/w4/outbound.test.ts` 는 client.query 를 SQL 문자열로 분기하는 목이다(PGR56 에서 잠금·잔액 분기 추가됨). 새 SQL(`app.platform_setting_get`)을 부르면 그 목에 분기가 없어 깨질 수 있다.
- 운영자 앱 서버 본보기 `apps/admin/src/server/refunds.ts:1-60`(getAdminPool().connect(), BEGIN/COMMIT/ROLLBACK, 오류 메시지 → OperatorError 매핑, finally release). 라우트 본보기 `apps/admin/src/app/api/v2/operator/refunds/route.ts`(authenticateOperator(req) → zod strict → 서버 함수 → `NextResponse.json(data, { headers: noStore })`, catch 에서 `createErrorResponse(...)`).
- 운영자 PG 시험 셋업 본보기 `tests/pg/w4_bs2_refund.test.ts:23-40`(initTestDb, `ALTER ROLE cobil_admin LOGIN`, `setAdminPool({ database, user: 'cobil_admin' })`, `seedPlatformOperators(client)`, TOTP·MFA 완료 2줄, sessionId)와 `:64-70` makeOpReq(createTestToken(uid, { session_id }) → Bearer 요청). 비활성 운영자는 `tests/pg/fixtures/pgr2a_seed.ts` seedPlatformOperators 반환값의 비활성 운영자를 쓴다.
- AI 실행 PG 시험 본보기 `tests/pg/pgr56_ai_token_debit.test.ts`(토큰 원장 시드·AI 호출·잔액 확인을 그대로 옮겨 쓴다).
- 운영자 가격 화면 `apps/admin/src/components/settings/AdminPricingSection.tsx`(166줄, 레거시 Firestore 저장, 맨 끝 저장 버튼 영역은 `<div className="pt-4 border-t border-blue-200 ...">`). 운영자 화면 fetch 시험 본보기 `apps/admin/src/components/auth/__tests__/w4_operator.ui.test.tsx:50-70`(fetch 목을 path 로 분기).
- 직원관리 `src/hooks/useStaffManagement.ts:55-70` loadBranches: `apiFetch("/api/v2/r/branches?limit=200")` → 실패면 `apiFetch("/api/companies/branches")` 폴백(:57-58). **`/api/v2/r/branches` 는 등록되지 않아 항상 404 → 늘 옛 경로로 떨어진다.** apiFetch(`src/lib/apiClient.ts:33-34`)는 Bearer 만 붙이고 회사 헤더는 안 붙인다. 회사 선택 본보기 `src/hooks/hr/useHrScope.ts:21`(`me?.currentCompanyId ?? auth.appUser?.company_id`).
- `/api/v2/me` 응답 `profile.branches` 는 `{ id, code, name }[]`(`src/server/auth/readCompanyProfile.ts:17-19,54`). 회사는 `x-company-id` 헤더로 고른다(`src/lib/v2/client.ts:47`).
- `src/components/staff/__tests__/staffManagement.ui.test.tsx:77-79` 가 `/api/companies/branches` 만 `{ branches: ['본사','강남점'] }` 로 목킹한다. 지점 이름을 단언하는 줄은 없다.

## §0 할 일 1번: 실패하는 시험부터
`tests/pg/pgr60_platform_setting.test.ts`(200줄 이하)를 먼저 쓰고 P1·P5·A2·R1 이 §1 전에 실패하는지 확인한다.

| 이름 | 준비 | 단언 |
|---|---|---|
| P1 운영자 저장 | cobil_admin 연결에서 `SELECT app.operator_set_platform_setting($활성운영자, 'token_cost.ai_execute', '25'::jsonb)` | 반환 jsonb key='token_cost.ai_execute', value=25; `app.platform_setting_get('token_cost.ai_execute')` = 25; `app.operator_audit` 에 action 'PLATFORM_SETTING_SET', succeeded true 행 1개 증가 |
| P2 비활성 운영자 거부 | 비활성 운영자 id 로 같은 호출 | 오류 메시지 'OPERATOR_INACTIVE'; 저장값·감사 행 수 변화 없음 |
| P3 잘못된 값 거부 | 값 '0', '1001', '2.5', '"10"' 각각 | 넷 다 'INVALID_REQUEST'; 저장값 변화 없음 |
| P4 모르는 키 거부 | 키 'token_cost.unknown', 'billing.x' | 둘 다 'INVALID_REQUEST' |
| P5 앱 역할 쓰기 불가 | cobil_app 역할(SET ROLE cobil_app)로 `operator_set_platform_setting` 호출, `INSERT INTO app.platform_setting` 직접 시도 | 둘 다 SQLSTATE 42501; 행 수 변화 없음 |
| P6 앱 역할 읽기 가능 | cobil_app 역할로 `app.platform_setting_get('token_cost.ai_execute')` | 저장값 반환(저장 전이면 NULL) |
| A1 기본값 10 | 설정 없음, 잔액 100, AI 호출 1회(pgr56 방식) | AI_USAGE 1행 amount -10, 잔액 90 |
| A2 설정값 적용 | 운영자 저장 25, 잔액 100, AI 호출 1회 | AI_USAGE amount -25, 잔액 75 |
| A3 설정값 기준 부족 | 운영자 저장 25, 잔액 20, AI 호출 | 402 INSUFFICIENT_TOKENS; ai_interaction·AI_USAGE 행 수 변화 없음 |
| R1 운영자 라우트 저장 | makeOpReq 로 PUT `/api/v2/operator/platform-settings` 본문 `{ key: 'token_cost.ai_execute', value: 30 }` | 200, 응답 `{ key: 'token_cost.ai_execute', value: 30 }`; get 함수 = 30 |
| R2 운영자 라우트 조회 | GET 같은 경로 | 200, 응답 `{ settings: { 'token_cost.ai_execute': { value: 30, default: 10 } } }` |
| R3 라우트 본문 검증 | PUT `{ key: 'token_cost.ai_execute', value: 0 }`, PUT `{ key: 'x', value: 5 }`, PUT 여분 필드 `{ key, value: 5, extra: 1 }` | 셋 다 400 INVALID_REQUEST; 저장값 변화 없음 |
| R4 운영자 아님 | 일반 회사 직원 토큰(createTestToken(env.seed.userAId))으로 PUT | 401 또는 403; 저장값 변화 없음 |

## §1 마이그레이션 `db/migrations/0055_platform_setting.sql`
1. 표 `app.platform_setting`: `setting_key text PRIMARY KEY CHECK (setting_key ~ '^(token_cost|billing)\.[a-z_]{1,60}$')`, `value jsonb NOT NULL`, `updated_at timestamptz NOT NULL DEFAULT clock_timestamp()`, `updated_by uuid REFERENCES app.platform_operator(id)`. `ALTER TABLE app.platform_setting ENABLE ROW LEVEL SECURITY;` 정책은 만들지 않는다. `REVOKE ALL ON app.platform_setting FROM PUBLIC;`
2. 읽기 `app.platform_setting_get(p_key text) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp` — `SELECT value FROM app.platform_setting WHERE setting_key = p_key`. `REVOKE ALL ON FUNCTION ... FROM PUBLIC; GRANT EXECUTE ON FUNCTION ... TO cobil_app, cobil_admin;`
3. 쓰기 `app.operator_set_platform_setting(p_operator_id uuid, p_key text, p_value jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp`:
   - 운영자 ACTIVE 검사(0052:29-31 그대로) → 아니면 'OPERATOR_INACTIVE'.
   - 허용 키는 정확히 `'token_cost.ai_execute'` 하나. 그 밖은 'INVALID_REQUEST'.
   - 값: `jsonb_typeof(p_value) = 'number'` 이고 정수(`p_value::text::numeric = trunc(p_value::text::numeric)`)이며 1 이상 1000 이하. 아니면 'INVALID_REQUEST'.
   - `INSERT ... ON CONFLICT (setting_key) DO UPDATE SET value = EXCLUDED.value, updated_at = clock_timestamp(), updated_by = EXCLUDED.updated_by`.
   - `IF NOT app.record_operator_audit(p_operator_id, NULL, 'PLATFORM_SETTING_SET', true) THEN RAISE EXCEPTION USING ERRCODE = 'P0001', MESSAGE = 'AUDIT_UNAVAILABLE'; END IF;`
   - 반환 `jsonb_build_object('key', p_key, 'value', p_value)`.
   - `REVOKE ALL ON FUNCTION ... FROM PUBLIC; GRANT EXECUTE ON FUNCTION ... TO cobil_admin;`(cobil_app 에는 주지 않는다).

## §2 토큰 단가 읽기 `src/server/ai/w4/tokens.ts`
- `AI_TOKENS_PER_CALL = 10` 은 지우지 않고 기본값으로 남긴다(주석: "기본값. 운영자 설정 token_cost.ai_execute 가 있으면 그 값").
- 새 함수 `export async function getAiTokenCost(client: PoolClient): Promise<number>` — `SELECT app.platform_setting_get('token_cost.ai_execute') AS v`. v 가 정수이고 1~1000 이면 그 값, 아니면(NULL·이상값) `AI_TOKENS_PER_CALL`.
- `lockAndAssertTokens` 반환형을 `Promise<number>` 로: 잠금 다음 줄에 `const cost = await getAiTokenCost(client)`, `balance < cost` 면 402(문구 그대로), 마지막 `return cost`.
- `debitAiTokens` 에 5번째 인자 `cost: number` 추가, amount 를 `-cost` 로.
- `src/server/ai/w4/execute.ts:35` → `const tokenCost = await lockAndAssertTokens(client, companyId);`, `:107` → `await debitAiTokens(client, companyId, memberId, interactionId, tokenCost);`. 다른 줄은 바꾸지 않는다.
- `src/server/ai/w4/outbound.test.ts`: client.query 목에 "SQL 이 `platform_setting_get` 을 포함하면 `{ rows: [{ v: null }] }`" 분기 **하나만** 추가한다. 기존 expect 는 하나도 지우거나 바꾸지 않는다.

## §3 운영자 앱
1. `apps/admin/src/server/platformSettings.ts`:
   - `PLATFORM_SETTING_DEFAULTS = { 'token_cost.ai_execute': AI_TOKENS_PER_CALL }` — 상수는 `../../../../src/server/ai/w4/tokens` 에서 import(refunds.ts:3-7 이 같은 방식으로 루트 src 를 import 한다).
   - `getPlatformSettings(session)`: getAdminPool 연결 → 키마다 `SELECT app.platform_setting_get($1) AS v` → `{ settings: { [key]: { value: number | null, default: number } } }`, finally release.
   - `setPlatformSetting(session, key, value)`: refunds.ts:30-60 구조 그대로(BEGIN, `SELECT app.operator_set_platform_setting($1::uuid, $2::text, $3::jsonb) AS data` 에 `[session.operatorId ?? null, key, JSON.stringify(value)]`, COMMIT, 오류 메시지 매핑 OPERATOR_INACTIVE→403, INVALID_REQUEST→400, AUDIT_UNAVAILABLE→503, 그 밖 503 INTERNAL, finally release). 반환 `{ key, value }`.
2. `apps/admin/src/app/api/v2/operator/platform-settings/route.ts`: refunds/route.ts 구조 그대로. `GET` = authenticateOperator → getPlatformSettings. `PUT` = authenticateOperator → `z.object({ key: z.enum(['token_cost.ai_execute']), value: z.number().int().min(1).max(1000) }).strict()` 실패면 `OperatorError(400, 'INVALID_REQUEST')` → setPlatformSetting. 응답 헤더 noStore.
3. 화면 `apps/admin/src/components/settings/TokenCostSection.tsx`(120줄 이하, "use client"): 마운트 때 `fetch('/api/v2/operator/platform-settings', { credentials: 'same-origin' })` → 숫자 입력칸 1개(라벨 "AI 호출 1회당 토큰", 저장값이 없으면 placeholder 로 기본값 10) + 저장 버튼(PUT, `content-type: application/json`, 본문 `{ key: 'token_cost.ai_execute', value }`). 저장 중 버튼 비활성, 성공 "저장했습니다", 실패 응답 code 별 문구: 401·403 "권한이 없습니다", 400 "1~1000 사이 정수만 됩니다", 그 밖 "잠시 후 다시 시도해 주세요". 레거시 Firestore 는 건드리지 않는다.
4. `AdminPricingSection.tsx`: 마지막 저장 버튼 영역 `<div className="pt-4 border-t border-blue-200 ...">` **바로 앞에** `<TokenCostSection />` 한 줄, 파일 위에 import 한 줄만 넣는다. 그 밖의 줄은 바꾸지 않는다.
5. 화면 시험 `apps/admin/src/components/settings/__tests__/tokenCostSection.ui.test.tsx`(fetch 목은 w4_operator.ui.test.tsx 본보기): T1 GET 값 25 → 입력칸 값 25 표시. T2 입력 40 → 저장 클릭 → PUT 1회, 본문 `{ key: 'token_cost.ai_execute', value: 40 }`, "저장했습니다" 표시. T3 PUT 이 400 `{ code: 'INVALID_REQUEST' }` → "1~1000 사이 정수만 됩니다" 표시.

## §4 묶음: 직원관리 지점 목록 (`src/hooks/useStaffManagement.ts:55-70`)
- `:57-62` 를 바꾼다: useAuth 에서 `me` 도 꺼내고 `const companyId = me?.currentCompanyId ?? appUser?.company_id;` → `const res = await apiFetch("/api/v2/me", { headers: companyId ? { "x-company-id": companyId } : undefined });` → `res.ok` 이면 `data.profile?.branches` 배열을 `b.name` 문자열 배열로 setCompanyBranches, 아니면 `setCompanyBranches([])`.
- `/api/v2/r/branches` 호출과 `/api/companies/branches` 폴백은 삭제한다. `:64-65` fetchBranchCodes 줄과 `:66-68` catch 는 그대로. useCallback 의존 배열에 companyId 를 만드는 값(`me?.currentCompanyId`, `appUser?.company_id`)을 넣는다.
- `staffManagement.ui.test.tsx:77-79` 의 `/api/companies/branches` 목을 `/api/v2/me` 목(`{ profile: { branches: [{ id: 'b1', code: 'HQ', name: '본사' }, { id: 'b2', code: 'GN', name: '강남점' }] } }`)으로 바꾸고, 새 시험 1개: 화면을 띄운 뒤 fetchMock 호출 URL 중 `/api/v2/me` 가 1회 이상, `/api/companies/branches`·`/api/v2/r/branches` 는 0회. 기존 expect 는 지우지 않는다.

## 금지 (쉬운 길 이름으로)
- 금지: 시험 통과용으로 `lockAndAssertTokens`·`debitAiTokens` 를 상수 10 으로 되돌리거나 설정 읽기를 건너뛰는 분기(예: `process.env.VITEST` 검사).
- 금지: `app.platform_setting` 에 RLS 정책을 만들거나 cobil_app 에 표 SELECT/INSERT 권한을 주는 것(읽기는 get 함수로만).
- 금지: `operator_set_platform_setting` 을 cobil_app 에 GRANT, 운영자 검사·감사 기록 생략.
- 금지: pgr56_ai_token_debit·w4_d_ai_boundary·w4_ad_operator_audit·w4_bs2_refund 시험 수정, outbound.test.ts 기존 expect 삭제·완화.
- 금지: §4 에서 옛 `/api/companies/branches` 폴백을 남기는 것, AdminPricingSection 의 기존 Firestore 저장 로직 변경.
- 모달 금지: 새 모달·팝업·다이얼로그를 만들지 않는다. 화면은 기존 가격 설정 화면(AdminPricingSection) 안에 섹션 1개만 추가한다.
- 막히면 고친 척하지 말고 REPORT 에 파일:줄과 이유를 적고 멈춘다(예: cobil_admin 이 record_operator_audit 실행 권한이 없으면 `db/migrations/0035_operator_audit.sql:59` GRANT 상황을 적고 멈춤).

## 끝내기
1. verify 명령을 포그라운드로 실행해 exit 0 확인.
2. `REPORT_PGR60-CFG.md`: 바꾼 파일 목록, §0 시험이 §1 전에 실패했던 출력 요약, verify 결과 끝 10줄, "남은 막음" 표(없으면 없음).
3. 커밋 1개: `git add` 는 owns 파일만, 메시지 `PGR60-CFG 운영자 전역 설정(토큰 단가) + 직원관리 지점 v2`. 금지: owns 밖 파일 커밋(이 계약은 `src/server/ai/w4/tokens.ts:5` 단가와 지점 목록만 다룬다).
