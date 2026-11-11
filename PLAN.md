---
intent: "PGR62-OCR — 매출 누수 막기 1단계. v2 명함 인식(OCR)이 토큰을 차감하지 않고, 외부 응답이 실패해도 가짜 명함(코빌테크/홍길동)을 성공으로 돌려준다. ① 기능별 공통 토큰 차감 함수(token_cost.<기능> 단가) ② 명함 OCR 에 차감 연결(성공 확정에만) ③ 가짜 결과·가짜 이미지 폴백 제거(실패는 실패로) ④ 관리자 화면에서 명함 인식 단가 편집."
risk: high
attempt: 1
owns:
  - src/server/ai/w4/tokens.ts
  - src/server/sales/businessCardOcr.ts
  - src/app/api/v2/crm/ocr/business-card/route.ts
  - db/migrations/0056_platform_setting_keys.sql
  - apps/admin/src/server/platformSettings.ts
  - apps/admin/src/app/api/v2/operator/platform-settings/route.ts
  - apps/admin/src/components/settings/TokenCostSection.tsx
  - apps/admin/src/components/settings/__tests__/tokenCostSection.ui.test.tsx
  - tests/pg/w4_s_ocr.test.ts
  - tests/pg/pgr62_ocr_token.test.ts
  - REPORT_PGR62-OCR.md
owns_source: "클로드 조사: processBusinessCardOcr 호출부는 src/app/api/v2/crm/ocr/business-card/route.ts:12 하나(grep processBusinessCardOcr src tests apps). lockAndAssertTokens·debitAiTokens·getAiTokenCost 호출부는 src/server/ai/w4/execute.ts:35,:107 과 apps/admin/src/server/platformSettings.ts:3(AI_TOKENS_PER_CALL import) — 기존 이름을 유지하므로 execute.ts 는 안 고친다. 기존 수정 8개 + 새 파일 3개(마이그레이션, PG 시험, 보고서)."
tests_checked: "명함 OCR: tests/pg/w4_s_ocr.test.ts(74줄, 201 기대 — 토큰 0·객체 바이트 없음·가짜 폴백에 기대고 있어 셋업 보강 필요, owns), tests/pg/w4_s_ocr_failure.test.ts(5건 모두 고지·민감항목·파일 검증 단계 400/404 — 토큰 잠금 앞이라 영향 없음, 수정 금지). AI 차감: tests/pg/pgr56_ai_token_debit.test.ts, tests/pg/w4_d_ai_boundary.test.ts(이름·메시지 유지로 영향 없음, 수정 금지). 설정: tests/pg/pgr60_platform_setting.test.ts(P4 'token_cost.unknown' 거부 유지, 수정 금지), apps/admin/src/components/settings/__tests__/tokenCostSection.ui.test.tsx(입력칸 1개 가정 → 행 구조로 바뀌어 선택자 교체, owns)."
verify: npx tsc --noEmit -p . && npx tsc --noEmit -p apps/admin && npx vitest run -c vitest.pg.config.mts tests/pg/pgr62_ocr_token.test.ts tests/pg/w4_s_ocr.test.ts tests/pg/w4_s_ocr_failure.test.ts tests/pg/pgr56_ai_token_debit.test.ts tests/pg/w4_d_ai_boundary.test.ts tests/pg/pgr60_platform_setting.test.ts tests/pg/fk_index.test.ts && cd apps/admin && npx vitest run src/components/settings/__tests__/tokenCostSection.ui.test.tsx && cd ../.. && node scripts/harness/line-guard.mjs && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && npm run lint
open:
  - none
---

# PGR62-OCR 기능별 토큰 차감 + 명함 OCR 연결 + 가짜 결과 제거

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- `src/server/ai/w4/tokens.ts` (43줄): `AI_TOKENS_PER_CALL = 10`(:5), `getAiTokenCost`(:7-14, `platform_setting_get('token_cost.ai_execute')`, 정수 1~1000 아니면 기본값), `lockAndAssertTokens(client, companyId)`(:16-30, advisory lock `'ai_token:' || companyId`, 잔액 SUM 식 :20-25, 부족하면 `HttpError(402, 'INSUFFICIENT_TOKENS', 'AI 토큰 잔액이 부족합니다')`), `debitAiTokens(client, companyId, memberId, interactionId, cost)`(:32-43, token_ledger INSERT event_type 'AI_USAGE', source_type 'ai_interaction', 키 `'ai_interaction:' + interactionId`, `ON CONFLICT (company_id, idempotency_key) DO NOTHING`). 호출부 `src/server/ai/w4/execute.ts:35,:107`, `apps/admin/src/server/platformSettings.ts:3`.
- 표 `app.token_ledger`(`db/migrations/0001_init.sql:2846-2857`): event_type text(CHECK 없음), amount bigint <>0, source_type, source_id uuid NOT NULL, idempotency_key NOT NULL, UNIQUE(company_id, idempotency_key).
- `src/server/sales/businessCardOcr.ts` (123줄) `processBusinessCardOcr(client, companyId, branchId, input)`(:17-22): 고지 검증 :24, 파일 조회·소유·AVAILABLE :27-41, **객체 읽기 실패 시 더미 PNG 로 대체 :44-53**, 매직바이트 :55-56, `endpoint = process.env.OCR_ENDPOINT || 'https://api.ocr-mock.test/v1/business-card'` :60, safeFetch :65-77(키 `process.env.OCR_API_KEY || 'mock-ocr-key'` :69), **res.ok 아니면 가짜 필드(코빌테크/홍길동) :82-88**, **catch 에서 NODE_ENV==='test' 면 가짜 필드 :90-95**, 아니면 502 OCR_PROVIDER_ERROR :97, 마스킹 :102, `recordOcrExtractionLog(..., 'SUCCESS')` :105-112 이 logId 반환, 응답 :114-120(`ocr_job_id: logId`). 요청 안에서 동기로 끝나며 ctx.client 트랜잭션 하나(`src/server/http/defineRoute.ts:143-158`) — 예외면 로그 INSERT 도 롤백된다.
- 라우트 `src/app/api/v2/crm/ocr/business-card/route.ts:11-13` 이 `processBusinessCardOcr(ctx.client, ctx.companyId, ctx.branchId ?? null, ctx.input)`. `ctx.memberId` 는 `src/server/http/types.ts:10`, `defineRoute.ts:150` 에서 주입된다.
- 객체 저장소 `src/server/storage/objectStore.ts:4-6` `put(key, body: Uint8Array, mime)`, `getObjectStore()` :19. PG 시험 설정 `vitest.pg.config.mts` 가 `OBJECT_STORE=local`, `OBJECT_STORE_DIR=<tmp>/cobil-pgtest-objects`. 시험 파일 객체는 `tests/pg/fixtures/w4_s_db.ts:24-50` createTestFileObject 가 `object_key = 'test-key-' + fileId` 행만 만들고 바이트는 안 넣는다.
- 시험 본보기 `tests/pg/pgr56_ai_token_debit.test.ts`: safeFetch 목 :24-29(`vi.spyOn(outbound, 'safeFetch').mockResolvedValue(new Response(...))`, `import * as outbound from '../../src/server/outbound/send'`), getBalance :33-40, setBalance :42-52(token_ledger GRANT 차액 INSERT). 명함 시험 셋업 `tests/pg/w4_s_ocr.test.ts:9-27`(initSalesTestDb, withSalesAdmin, createTestFileObject, callPostOcr/callGetOcr from `./fixtures/w4_s_api`).
- 설정: `db/migrations/0055_platform_setting.sql` setting_key CHECK `^(token_cost|billing)\.[a-z_]{1,60}$`(:4), `operator_set_platform_setting` :23-63 의 키 허용 `IF p_key <> 'token_cost.ai_execute' THEN RAISE ... 'INVALID_REQUEST'`(:37-39), REVOKE/GRANT :65-66. 관리자 `apps/admin/src/server/platformSettings.ts:5-7` PLATFORM_SETTING_DEFAULTS(키 1개, getPlatformSettings :9-26 가 키마다 자동 조회), zod `apps/admin/src/app/api/v2/operator/platform-settings/route.ts:12` `z.enum(['token_cost.ai_execute'])`. 화면 `apps/admin/src/components/settings/TokenCostSection.tsx`(102줄): 상태 :6-10, GET :16-22(키 하드코딩 :19), handleSave :35-61(PUT 본문 키 :43, 상태별 문구 :45-55: 200 '저장했습니다', 401/403 '권한이 없습니다', 400 '1~1000 사이 정수만 됩니다', 그 밖 '잠시 후 다시 시도해 주세요'), 입력칸 1개 :63-99. 화면 시험 `__tests__/tokenCostSection.ui.test.tsx`(96줄) T1 :46 GET 25→입력값 25, T2 :55 40 입력·저장→PUT 1회 본문 `{key:'token_cost.ai_execute', value:40}`·'저장했습니다', T3 :76 PUT 400→'1~1000 사이 정수만 됩니다'. `host.querySelector('input')`/`('button')` 첫 요소에 의존.

## §0 할 일 1번: 실패하는 시험부터
`tests/pg/pgr62_ocr_token.test.ts`(새 파일, 200줄 이하)를 먼저 쓰고 §2 전에 K1·K2·K3·K5·K6 이 실패하는지 확인해 보고서에 적는다.
셋업: `w4_s_ocr.test.ts:9-27` 처럼 `initSalesTestDb('pgr62_ocr')`, createTestFileObject(AVAILABLE, image/png) 로 fileId. 바이트는 `getObjectStore().put('test-key-' + fileId, PNG, 'image/png')`(PNG = `Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489', 'hex')`). getBalance/setBalance 는 pgr56 :33-52 를 이 파일 안에 옮겨 쓴다(관리자 연결은 withSalesAdmin). `beforeEach`: `vi.restoreAllMocks()`, `vi.stubEnv('OCR_ENDPOINT', 'https://ocr.example.test/v1/business-card')`, `vi.stubEnv('OCR_API_KEY', 'test-ocr-key')`, safeFetch 목이 200 `{"fields":{"company_name":"테스트상사","contact_name":"김시험","email":"kim@example.test"}}` 반환. `afterEach`: `vi.unstubAllEnvs()`. 요청 본문은 `w4_s_ocr.test.ts:32-37` 과 같다.

| 이름 | 준비 | 기대 |
|---|---|---|
| K1 성공 차감 | setBalance(companyA, 1000) | 201, body.status 'SUCCESS', body.parsed_fields.company_name === '테스트상사'; 잔액 990; `token_ledger WHERE source_id = body.ocr_job_id` 1행, event_type 'OCR_USAGE', amount -10, source_type 'ocr_extraction_log', idempotency_key 'ocr_business_card:' + body.ocr_job_id |
| K2 잔액 부족 | setBalance 5 | 402, code 'INSUFFICIENT_TOKENS'; safeFetch 호출 0회; 잔액 5; ocr_extraction_log 행 수 요청 전과 같음 |
| K3 공급자 실패 | setBalance 1000, safeFetch 목이 `new Response('err', {status: 500})` | 502, code 'OCR_PROVIDER_ERROR'; 응답 본문 문자열에 '홍길동'·'코빌테크' 없음; 잔액 1000; 로그 행 수 그대로 |
| K4 운영자 단가 | setBalance 1000, 관리자 연결로 `INSERT INTO app.platform_setting (setting_key, value) VALUES ('token_cost.ocr_business_card', '25'::jsonb)` (끝나면 DELETE) | 201, 잔액 975 |
| K5 파일 못 읽음 | 바이트를 put 하지 않은 새 fileId, setBalance 1000 | 503, code 'FILE_READ_FAILED'; safeFetch 0회; 잔액 1000 |
| K6 설정 없음 | `vi.stubEnv('OCR_ENDPOINT', '')`, setBalance 1000 | 503, code 'OCR_NOT_CONFIGURED'; safeFetch 0회; 잔액 1000 |
| K7 네트워크 예외 | safeFetch 목이 `mockRejectedValue(new Error('ECONNRESET'))`, setBalance 1000 | 502, code 'OCR_PROVIDER_ERROR'; 잔액 1000 |

## §1 공통 차감 함수 (`src/server/ai/w4/tokens.ts`)
`:5` 다음에 추가:
```ts
export const FEATURE_TOKEN_DEFAULTS = { ai_execute: AI_TOKENS_PER_CALL, ocr_business_card: 10 } as const;
export type TokenFeature = keyof typeof FEATURE_TOKEN_DEFAULTS;
```
새 함수 3개:
- `getFeatureTokenCost(client, feature: TokenFeature): Promise<number>` — `:7-14` 와 같은 몸통, 키는 `'token_cost.' + feature`(매개변수 `$1` 로), 기본값 `FEATURE_TOKEN_DEFAULTS[feature]`.
- `lockAndAssertFeatureTokens(client, companyId, feature: TokenFeature): Promise<number>` — `:16-30` 몸통 그대로(같은 advisory lock 문자열 `'ai_token:'` 유지 — 회사 잔액 하나를 모든 기능이 공유하므로), 단가는 getFeatureTokenCost, 402 메시지는 `feature === 'ai_execute' ? 'AI 토큰 잔액이 부족합니다' : '토큰 잔액이 부족합니다'`.
- `debitFeatureTokens(client, p: { companyId: string; memberId: string; eventType: string; sourceType: string; sourceId: string; idempotencyKey: string; cost: number }): Promise<void>` — `:39-42` 의 INSERT 를 매개변수화(event_type $3, amount $4 = -cost, source_type $5, source_id $6, idempotency_key $7), ON CONFLICT DO NOTHING 유지.
기존 3개는 이름·시그니처 그대로 두고 몸통만 위임: `getAiTokenCost = getFeatureTokenCost(client, 'ai_execute')`, `lockAndAssertTokens = lockAndAssertFeatureTokens(client, companyId, 'ai_execute')`, `debitAiTokens` → `debitFeatureTokens(client, { companyId, memberId, eventType: 'AI_USAGE', sourceType: 'ai_interaction', sourceId: interactionId, idempotencyKey: 'ai_interaction:' + interactionId, cost })`.

## §2 명함 OCR 연결 (`src/server/sales/businessCardOcr.ts`)
1. 시그니처 `:17-22` 에 `memberId: string` 을 `branchId` 다음에 추가. import 에 `lockAndAssertFeatureTokens, debitFeatureTokens` from `'../ai/w4/tokens'`.
2. `:41` 다음(파일 AVAILABLE 확인 뒤)에 `const tokenCost = await lockAndAssertFeatureTokens(client, companyId, 'ocr_business_card');`
3. `:43-53` 을 다음으로 교체(더미 버퍼 제거):
```ts
  // 3. 파일 바이너리 로드 및 매직 바이트 검증 (읽기 실패는 실패로 — 가짜 이미지로 대체하지 않는다)
  let buffer: Buffer;
  try {
    buffer = Buffer.from(await getObjectStore().get(file.object_key));
  } catch {
    throw new HttpError(503, 'FILE_READ_FAILED', '파일을 읽을 수 없습니다. 잠시 후 다시 시도해 주세요');
  }
```
4. `:60` 을 `const endpoint = process.env.OCR_ENDPOINT;` 로, 바로 다음에 `const ocrKey = process.env.OCR_API_KEY;` 와 `if (!endpoint || !ocrKey) throw new HttpError(503, 'OCR_NOT_CONFIGURED', '명함 인식 서비스가 설정되지 않았습니다');`. `:69` 를 `` authorization: `Bearer ${ocrKey}`, `` 로.
5. `:79-99` 를 다음으로 교체(가짜 필드 두 곳·NODE_ENV 분기 제거):
```ts
    if (!res.ok) {
      throw new HttpError(502, 'OCR_PROVIDER_ERROR', '명함 인식 서비스와의 통신에 실패했습니다');
    }
    const data = await res.json();
    parsedRaw = (data && (data.fields || data.data || data)) || {};
  } catch (err: any) {
    if (err instanceof HttpError) throw err;
    throw new HttpError(502, 'OCR_PROVIDER_ERROR', '명함 인식 서비스와의 통신에 실패했습니다');
  }
```
6. `:112` 로그 기록 다음, return 앞에:
`await debitFeatureTokens(client, { companyId, memberId, eventType: 'OCR_USAGE', sourceType: 'ocr_extraction_log', sourceId: logId, idempotencyKey: 'ocr_business_card:' + logId, cost: tokenCost });`
라우트 `src/app/api/v2/crm/ocr/business-card/route.ts:12` 를 `processBusinessCardOcr(ctx.client, ctx.companyId, ctx.branchId ?? null, ctx.memberId, ctx.input)` 로.

## §3 기존 명함 시험 셋업 보강 (`tests/pg/w4_s_ocr.test.ts`) — 단언은 그대로
- `beforeAll` 에서 fileId 생성 뒤: `getObjectStore().put('test-key-' + fileId, PNG, 'image/png')`(§0 과 같은 PNG), withSalesAdmin 으로 companyA 에 token_ledger GRANT 1000 1행(pgr56 :46-49 INSERT 형식).
- `beforeEach`: `vi.stubEnv` 두 개(§0 과 같은 값), safeFetch 목 200 `{"fields":{"company_name":"테스트상사","contact_name":"김시험","email":"kim@example.test","phone":"010-1234-5678"}}`. `afterEach`: `vi.restoreAllMocks(); vi.unstubAllEnvs();`.
- `:40-47`, `:63-71` 의 expect 는 한 줄도 바꾸거나 지우지 마라.

## §4 운영자 단가 키 추가
- 새 `db/migrations/0056_platform_setting_keys.sql`: `0055_platform_setting.sql:23-66`(함수 정의 + REVOKE/GRANT)을 그대로 복사하되 `CREATE OR REPLACE FUNCTION` 으로, 키 검사 한 줄만 `IF p_key NOT IN ('token_cost.ai_execute', 'token_cost.ocr_business_card') THEN` 으로 바꾼다. 첫 줄 주석 `-- 0056: 운영자 설정 허용 키에 token_cost.ocr_business_card 추가`. 0055 는 고치지 마라.
- `apps/admin/src/server/platformSettings.ts:5-7` 에 `'token_cost.ocr_business_card': FEATURE_TOKEN_DEFAULTS.ocr_business_card` 추가(import 를 `FEATURE_TOKEN_DEFAULTS` 로 바꾸고 기존 키 값은 `FEATURE_TOKEN_DEFAULTS.ai_execute`).
- `apps/admin/src/app/api/v2/operator/platform-settings/route.ts:12` 를 `z.enum(['token_cost.ai_execute', 'token_cost.ocr_business_card'])`.

## §5 관리자 화면 행 구조 (`TokenCostSection.tsx`, 150줄 이하)
- 파일 위에 `const ROWS = [{ key: 'token_cost.ai_execute', label: 'AI 호출 토큰 단가' }, { key: 'token_cost.ocr_business_card', label: '명함 인식 토큰 단가' }] as const;`
- 상태를 키별로: `costs: Record<string, string>`, `defaults: Record<string, number>`, `savingKey: string | null`, `messages: Record<string, string>`, `loading`.
- GET 한 번(:16 그대로)으로 각 키 `data.settings[key]?.value ?? data.settings[key]?.default` 를 문자열로 채운다.
- 행마다 `<label htmlFor={id}>{label}</label>`, `<input id={id} aria-label={label} type="number" .../>`, `<button aria-label={`${label} 저장`}>저장</button>`, 그 행의 메시지. 저장은 그 행의 key 로 PUT `{ key, value: Number(costs[key]) }`, 상태별 문구는 `:45-55` 그대로.
- 시험 `__tests__/tokenCostSection.ui.test.tsx`: GET 스텁에 두 키를 넣고(`'token_cost.ocr_business_card': { value: null, default: 10 }`), T1·T2·T3 의 선택자를 `host.querySelector('input[aria-label="AI 호출 토큰 단가"]')`, `host.querySelector('button[aria-label="AI 호출 토큰 단가 저장"]')` 로 바꾼다. 기대값(25, 본문 `{key:'token_cost.ai_execute', value:40}`, PUT 1회, '저장했습니다', '1~1000 사이 정수만 됩니다')은 그대로. T4 추가: 명함 행 입력값이 '10' 으로 보이고, 30 입력·저장 시 PUT 본문 `{ key: 'token_cost.ocr_business_card', value: 30 }`, 그 행에 '저장했습니다'.

## 금지 (쉬운 길)
- 가짜 명함 필드(코빌테크·홍길동·gildong)나 더미 이미지 버퍼를 어떤 분기에도 남기지 마라. `NODE_ENV === 'test'` 분기 금지 — 시험은 safeFetch 목과 stubEnv 로만 통과시킨다.
- 차감을 safeFetch 앞에서 하지 마라(잔액 검사만 앞, 기록은 로그 INSERT 뒤). 실패 경로에서 차감 금지.
- `src/server/ai/w4/execute.ts`, `tests/pg/w4_s_ocr_failure.test.ts`, `tests/pg/pgr56_ai_token_debit.test.ts`, `tests/pg/pgr60_platform_setting.test.ts`, `db/migrations/0055_platform_setting.sql`, `src/server/http/defineRoute.ts` 수정 금지. 기존 단언 삭제·완화·skip 금지.

## 완료
verify 를 포그라운드로 끝까지 돌려 exit 0 을 확인한다(PG 시험이 ECONNREFUSED 5432 면 멈추고 보고 — 코드를 바꿔 우회하지 마라). `REPORT_PGR62-OCR.md`: 바뀐 파일과 줄 수, §0 구현 전 실패 이름, verify 단계별 결과(파일별 통과 수), 남은 막음 표(없으면 '없음'). 그다음 owns 파일과 PLAN.md 만 `git add` 하고 `git commit -m "PGR62-OCR: 기능별 토큰 차감, 명함 OCR 차감 연결, 가짜 결과 제거, 관리자 단가 키"`. 커밋 전 금지 재확인: `src/server/sales/businessCardOcr.ts:82-95` 에 있던 가짜 필드가 남지 않았는지 `grep -n "홍길동\|코빌테크\|NODE_ENV" src/server/sales/businessCardOcr.ts` 결과가 비어야 한다, owns 밖 커밋 금지.
