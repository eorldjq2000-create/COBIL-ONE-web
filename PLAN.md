---
intent: "PGR56-TKD — v2 AI 실행(executeAi)이 지금 토큰 잔액을 보지도 깎지도 않는다. 실행 전에 회사별 잠금으로 잔액을 확인해 모자라면 402 로 막고, 성공한 실행마다 token_ledger 에 -10 을 남긴다."
risk: medium
attempt: 1
owns:
  - src/server/ai/w4/tokens.ts
  - src/server/ai/w4/execute.ts
  - src/server/ai/w4/outbound.test.ts
  - tests/pg/w4_d_ai_boundary.test.ts
  - tests/pg/w4_d_http.test.ts
  - tests/pg/w4_d_u7_ai_search.test.ts
  - tests/pg/pgr56_ai_token_debit.test.ts
  - REPORT_PGR56-TKD.md
owns_source: "기존 파일 수정 5개(src/server/ai/w4/execute.ts 토큰 확인·차감 호출 2곳, 시험 4개는 준비 코드에 토큰 적립 또는 목 분기만 추가), 새 파일 3개(src/server/ai/w4/tokens.ts, tests/pg/pgr56_ai_token_debit.test.ts, 보고서)."
tests_checked: "executeAi 호출부는 src/app/api/v2/ai/execute/route.ts:12 하나(인자·반환 형식 불변이라 수정 안 함). executeAi 를 직접·라우트로 부르는 시험은 src/server/ai/w4/outbound.test.ts, tests/pg/w4_d_ai_boundary.test.ts, tests/pg/w4_d_http.test.ts, tests/pg/w4_d_u7_ai_search.test.ts 네 개뿐(grep 'executeAi|ai/execute/route' 확인). 잔액 공식을 쓰는 tests/pg/w4_b_rights.test.ts, tests/pg/me_profile.test.ts 는 회귀 확인용으로 verify 에 넣고 수정하지 않는다."
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.pg.config.mts tests/pg/pgr56_ai_token_debit.test.ts tests/pg/w4_d_ai_boundary.test.ts tests/pg/w4_d_http.test.ts tests/pg/w4_d_u7_ai_search.test.ts tests/pg/w4_b_rights.test.ts tests/pg/me_profile.test.ts && npx vitest run src/server/ai/w4/outbound.test.ts && node scripts/harness/line-guard.mjs && npm run lint
open:
  - none
---
# PGR56-TKD v2 AI 실행 토큰 잔액 확인·차감

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- `src/server/ai/w4/execute.ts:13-123` executeAi 순서: 정책 확인(:21-22) → 금지 PII 400(:24-30) → 가림(:32) → ai_interaction INSERT(:34-49) → safeFetch(:59-86, 실패 시 FAILED 로 바꾸고 다시 throw) → COMPLETED(:99-102) → recordAiUsage(:104-111) → 반환.
- 라우트 `src/app/api/v2/ai/execute/route.ts` 는 defineRoute 안에서 돈다. defineRoute(`src/server/http/defineRoute.ts:113-166`)는 핸들러 전체를 withRequest 한 트랜잭션으로 감싸고, throw 하면 전부 ROLLBACK 한다. 같은 Idempotency-Key 재요청은 저장된 응답을 돌려준다(:119-160). **그래서 token_hold 는 쓰지 않는다** — 잔액 확인과 차감이 같은 트랜잭션이고, 실패하면 차감도 함께 사라진다.
- 잔액 공식(이미 두 곳에서 같은 식): `src/server/billing/rights.ts:27-33`, `src/server/auth/readCompanyProfile.ts:42-46` = `SUM(token_ledger.amount where cancelled_at is null) - SUM(token_hold.amount where status='HELD' and cancelled_at is null)`.
- `app.token_ledger`(`db/migrations/0001_init.sql:2846-2857`): event_type text, amount bigint ≠0, source_type text, source_id uuid not null, idempotency_key text not null, unique(company_id, idempotency_key), UPDATE/DELETE 금지 트리거(:4268). cobil_app 에 insert 권한 있음(:4317-4323). 공통 열 company_id 필수, created_by 선택(:124-138).
- 시험 적립 본보기 `tests/pg/w4_b_rights.test.ts:51-54`: `INSERT INTO app.token_ledger (id, company_id, event_type, amount, source_type, source_id, idempotency_key) VALUES ($1,$2,'GRANT',5000,'ADMIN',$3,$4)`.
- PG 시험 3개의 준비는 `tests/pg/fixtures/pgr7_kpi_env.ts` initKpiEnv(env.db 는 postgres 관리자 연결 — RLS 무시). **픽스처 파일은 고치지 마라.**
- 단위 시험 `src/server/ai/w4/outbound.test.ts` 는 mockClient.query 를 SQL 문자열 포함 여부로 분기한다(:38, :88, :134 세 곳). 모르는 SQL 은 `{ rows: [] }`.

## §0 할 일 1번: 실패하는 시험부터
`tests/pg/pgr56_ai_token_debit.test.ts` 를 먼저 쓰고 T1·T2·T4 가 §1 구현 전에 실패하는 것을 확인한다. 200줄 이하. 셋업은 `tests/pg/w4_d_ai_boundary.test.ts:12-28` 방식(initKpiEnv, safeFetch spy). AI 정책은 `upsertAiPolicy(env.db, companyAId, {...})` — 본보기 `tests/pg/w4_d_u7_ai_search.test.ts:10-20` 그대로. 각 시험 전에 companyA 의 token_ledger 를 지울 수 없으므로(삭제 금지 트리거) **시험마다 새 잔액을 맞추려면 직전 잔액을 읽어 차액만큼 GRANT 행(음수 가능, 0 은 금지)을 넣는 헬퍼 setBalance(n)** 를 이 파일 안에 만든다.

| 이름 | 준비 | 단언 |
|---|---|---|
| T1 성공 차감 | setBalance(1000), safeFetch 200 | 반환 status 'COMPLETED'; token_ledger 에 event_type 'AI_USAGE', amount -10, source_type 'ai_interaction', source_id = 반환 interaction_id, idempotency_key = 'ai_interaction:'+interaction_id 인 행 정확히 1개; 잔액 990 |
| T2 잔액 부족 | setBalance(5) | executeAi 가 HttpError status 402, code 'INSUFFICIENT_TOKENS' 로 거부; safeFetch 호출 0회; 호출 전후 ai_interaction 건수 같음; token_ledger 건수 같음 |
| T3 게이트웨이 실패 | setBalance(1000), safeFetch 가 status 500 Response | executeAi 가 'AI_GATEWAY_ERROR' 로 거부; 그 회사의 event_type 'AI_USAGE' 행 수가 호출 전과 같음; 잔액 1000 |
| T4 동시 실행 | setBalance(10). env.db 와 같은 접속 정보로 pg Client 2개를 새로 열어 각각 BEGIN 후 executeAi 를 Promise.allSettled 로 동시에 부르고 각자 COMMIT(실패한 쪽은 ROLLBACK) | fulfilled 정확히 1개, rejected 1개(402 INSUFFICIENT_TOKENS); 최종 잔액 0; AI_USAGE 행 1개 증가 |
| T5 잔액 경계 | setBalance(10) | 성공, 잔액 0 |

## §1 구현
1. 새 파일 `src/server/ai/w4/tokens.ts`(40줄 이하):
   - `export const AI_TOKENS_PER_CALL = 10;` 위에 주석 `// 호출당 10토큰: 레거시 AI_ADVANCED 기준. 단가는 사장님 결정 대기(토큰 가격 결정 G).`
   - `export async function lockAndAssertTokens(client: PoolClient, companyId: string): Promise<void>`: ① `SELECT pg_advisory_xact_lock(hashtextextended('ai_token:' || $1::text, 0))` ② 위 잔액 공식 그대로 한 쿼리(`rights.ts:27-31` 문자열을 옮겨 쓴다) ③ `Number(balance) < AI_TOKENS_PER_CALL` 이면 `throw new HttpError(402, 'INSUFFICIENT_TOKENS', 'AI 토큰 잔액이 부족합니다')`. 잠금 줄 위에 주석 `// ponytail: 회사 단위 잠금이 AI 응답(최대 15초) 동안 유지돼 같은 회사 AI 호출은 줄을 선다. 동시 처리량이 문제되면 token_hold 선점 방식으로 바꾼다.`
   - `export async function debitAiTokens(client: PoolClient, companyId: string, memberId: string, interactionId: string): Promise<void>`: `INSERT INTO app.token_ledger (company_id, created_by, event_type, amount, source_type, source_id, idempotency_key) VALUES ($1, $2, 'AI_USAGE', $3, 'ai_interaction', $4, $5) ON CONFLICT (company_id, idempotency_key) DO NOTHING` 값 `[companyId, memberId, -AI_TOKENS_PER_CALL, interactionId, 'ai_interaction:' + interactionId]`.
2. `src/server/ai/w4/execute.ts`: `:32` 가림 다음, `:34` ai_interaction INSERT **앞**에 `await lockAndAssertTokens(client, companyId);`. `:99-102` COMPLETED UPDATE 바로 다음, recordAiUsage 앞에 `await debitAiTokens(client, companyId, memberId, interactionId);`. 그 밖의 줄은 건드리지 마라.
3. 기존 시험 준비 보강(단언은 한 글자도 바꾸지 마라):
   - `tests/pg/w4_d_ai_boundary.test.ts`, `tests/pg/w4_d_http.test.ts`, `tests/pg/w4_d_u7_ai_search.test.ts`: 각 beforeAll 의 initKpiEnv 다음 줄에 env.db 로 companyAId 에 GRANT 100000 적립 1행(본보기 `w4_b_rights.test.ts:51-54`, idempotency_key 는 `grant-${crypto.randomUUID()}`).
   - `src/server/ai/w4/outbound.test.ts` 의 mockImplementation 세 곳(:38, :88, :134) 각각 맨 앞에 두 분기 추가: `if (sql.includes('pg_advisory_xact_lock')) return { rows: [] };` 와 `if (sql.includes('FROM app.token_ledger')) return { rows: [{ balance: '100000' }] };`. INSERT 는 기본 `{ rows: [] }` 로 충분하다.

## 금지
- 단언 삭제·완화·skip, 기대값 변경, executeAi 가 토큰 검사를 건너뛰는 옵션·환경변수 추가, 시험에서 tokens.ts 를 vi.mock 으로 통째로 막기, 픽스처 `pgr7_kpi_env.ts` 수정, token_hold 사용, 마이그레이션 추가, rights.ts·readCompanyProfile.ts 수정.
- 허용: 위 §3 에 적은 준비 코드 추가, 새 시험 파일 안의 헬퍼.

## 끝내기
verify 를 포그라운드로 끝까지 돌려 exit 0 을 확인한다. `REPORT_PGR56-TKD.md`: 바뀐 파일과 줄 수, verify 단계별 결과, 시험 이름별 PASS 목록, §0 에서 구현 전 실패를 확인한 시험 이름, 남은 막음 표(없으면 '없음'). 그 다음 owns 의 파일만 `git add` 하고 `git commit -m "PGR56-TKD: v2 AI 실행 토큰 잔액 확인·차감"`.
커밋 전 금지 재확인: `src/server/ai/w4/execute.ts:21-30` 정책·PII 검사 순서를 바꾸지 마라, `src/server/http/defineRoute.ts:113-166` 은 수정 금지(읽기만), owns 밖 파일 커밋 금지.
