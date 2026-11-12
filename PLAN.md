---
intent: "PGR75-OUTBOUNDMOCK: PGR70 이 AI 토큰 잔액 조회를 SUM(token_ledger) 원문에서 app.token_available() 함수 호출로 바꿔, 가짜 DB 가 'FROM app.token_ledger' 문구로 잔액을 돌려주던 src/server/ai/w4/outbound.test.ts 2건이 '잔액 부족(402)'으로 실패한다. 가짜 DB 응답 조건에 새 조회를 더해 시험이 원래 보려던 외부 송신 격리를 다시 검사하게 한다"
risk: low
base: "fc78378b"
bundle: "PGR70 회귀 보정. 같은 시점에 도는 PGR74-I18N 은 이미 디스패치돼 owns 를 늘릴 수 없어 묶지 못했다"
owns:
  - src/server/ai/w4/outbound.test.ts
  - REPORT_PGR75-OUTBOUNDMOCK.md
owns_source: "클로드 조사(레인 rebuild/pgr35-all HEAD fc78378b, 메인 PC 재현: outbound.test.ts 2 실패 HttpError 'AI 토큰 잔액이 부족합니다'). 잔액 조회는 src/server/ai/w4/tokens.ts 의 lockAndAssertFeatureTokens 가 PGR70(7ab97bb2) 이후 SELECT app.token_available 로 한다. 가짜 DB 로 'app.token_ledger' 를 흉내 내는 단위 시험은 이 파일 하나뿐(git grep -ln app.token_ledger -- src 의 test 파일)."
tests_checked: "src/server/ai/w4/outbound.test.ts:40, :93, :142 의 가짜 DB 조건. 단언은 바꾸지 않는다. tokens.ts 를 쓰는 PG 시험(tests/pg/pgr56_ai_token_debit, pgr62_ocr_token, w4_d_ai_boundary)은 PGR70 verify 에서 통과했다."
verify: npx tsc --noEmit -p . && npx vitest run src/server/ai/w4/outbound.test.ts && npx vitest run -c vitest.pg.config.mts tests/pg/pgr56_ai_token_debit.test.ts tests/pg/w4_d_ai_boundary.test.ts && node scripts/harness/line-guard.mjs && npm run lint
attempt: 1
open:
  - none
---

# PGR75-OUTBOUNDMOCK 외부 송신 시험의 가짜 잔액 조회 조건 갱신

## 확정 사실 (클로드 조사 끝 — 다시 조사하지 마라)
- 실패: `npx vitest run src/server/ai/w4/outbound.test.ts` → 2건 `HttpError: AI 토큰 잔액이 부족합니다`(402 INSUFFICIENT_TOKENS).
- 원인: 가짜 DB(`src/server/ai/w4/outbound.test.ts:38-`, `:91-`, `:140-`)가 `sql.includes('FROM app.token_ledger')` 일 때만 `{ rows: [{ balance: '100000' }] }` 를 준다. PGR70 이후 잔액 조회 SQL 은 `SELECT app.token_available($1::uuid) AS balance` 라 이 조건에 안 걸려 잔액이 없다고 판정된다.

## §0 할 일 1번
레인에서 `npx vitest run src/server/ai/w4/outbound.test.ts` 실패 2건을 보고서에 적는다.

## §1 구현 (이 세 줄만)
- `src/server/ai/w4/outbound.test.ts:40`, `:93`, `:142` 의 조건을
  `if (sql.includes('FROM app.token_ledger') || sql.includes('app.token_available')) return { rows: [{ balance: '100000' }] };`
  로 바꾼다. 다른 줄 변경 금지.

## 금지 (쉬운 길 이름으로)
- `src/server/ai/w4/tokens.ts` 등 소스 수정, 단언 삭제·완화·skip, 잔액 검사를 건너뛰게 하는 목(`lockAndAssertFeatureTokens` 를 vi.mock 으로 비우기).

## 완료 조건
- `src/server/ai/w4/outbound.test.ts:40`·`:93`·`:142` 세 줄만 바뀌고 3건 모두 통과.
- verify 전체 exit 0. 실패하면 고친 척하지 말고 실패와 오류를 보고서에 적고 멈춘다.
- 커밋: owns 파일만 `git add` 후 `test(ai): PGR75-OUTBOUNDMOCK 가짜 잔액 조회 조건 갱신` 으로 커밋. push 금지.
