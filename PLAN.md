---
intent: "PGR29-LG — 통합 브랜치 line-guard FAIL(200줄 초과 3파일)을 동작·단언 변경 없이 파일 분할로 해소한다."
risk: low
bundle: "줄 수 래칫 회복 — 재고 화면 병합(1361c411)이 만든 초과 3건."
owns:
  - "tests/pg/w4_f_journal.test.ts"
  - "tests/pg/fixtures/seed.ts"
  - src/components/warehouse/StockMovementForm.tsx
  - src/components/warehouse/stockMovementForm/**
  - src/components/warehouse/__tests__/BranchTransferForm.ui.test.tsx
  - src/components/warehouse/__tests__/BranchTransferForm.*.ui.test.tsx
  - src/components/warehouse/__tests__/StockMovementForm.ui.test.tsx
  - src/components/warehouse/__tests__/StockMovementForm.*.ui.test.tsx
  - src/components/warehouse/__tests__/warehouseFormTestSupport.ts
  - REPORT_PGR29-LG.md
owns_source: "클로드 확인(11-10 04:00) — 줄 수 가드 출력: StockMovementForm.tsx 203줄, __tests__/BranchTransferForm.ui.test.tsx 307줄, __tests__/StockMovementForm.ui.test.tsx 287줄, 기준선 0."
verify: "npx tsc --noEmit && npx vitest run && node scripts/harness/modal-portal-guard.mjs && node scripts/harness/view-inline-guard.mjs && node scripts/harness/line-guard.mjs && npx vitest run -c vitest.pg.config.mts"
attempt: 2
prior_failure:
  - "1차 줄 수 분할은 통과(단언 총수 296→296). 이번 절은 별개 소형 수정 묶음."
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이.
**금지: 단언·시험 케이스 삭제, 기대값 변경, 시험 제한 시간 변경, 기능 코드 삭제, 줄을 합쳐 한 줄을 길게 만드는 편법(가독성 유지).**

## 할 일
1. 분할 전 `npx vitest run -c vitest.ui.config.mts src/components/warehouse` 의 시험 개수(Tests N passed) 원문을 REPORT 에 적는다.
2. `StockMovementForm.tsx`(203줄): 검증 함수·멱등키 보관 로직을 `src/components/warehouse/stockMovementForm/` 아래 순수 함수 파일로 빼서 200줄 이하로. 동작 동일.
3. 시험 2파일: 공용 목·렌더 헬퍼를 `__tests__/warehouseFormTestSupport.ts` 로 빼고, 케이스를 주제별 새 파일(예: `StockMovementForm.validation.ui.test.tsx`, `BranchTransferForm.submit.ui.test.tsx`)로 나눈다. 각 파일 200줄 이하. 케이스는 한 개도 빠지면 안 된다.
4. 분할 뒤 같은 명령의 시험 개수가 1번과 **같거나 많은지** 원문 비교를 REPORT 에. line-guard·tsc 원문.

## 2절 (attempt 2) — 회계 시험 날짜 보정. 1절 결과는 그대로 두고 이 절만 한다. 원인은 클로드가 확정했다
원인: tests/pg/fixtures/seed.ts:113-115 가 계정 valid_from 을 CURRENT_DATE 로 넣는데 tests/pg/pgr3_5_flow.test.ts:74,109 는 posting_date 를 '2026-11-09' 로 고정한다. 11-10 부터 전표일이 계정 유효 시작 전이 되어 src/server/finance/w4/write.ts:15-17 이 INVALID_ACCOUNT 400 을 낸다. 서버 코드는 옳다 — 고치지 마라.
1. 실패하는 시험 먼저: tests/pg/w4_f_journal.test.ts:31 의 it.each 목록에 'not-yet-valid' 를 추가한다. 이 변형은 시험 전에 `SELECT valid_from FROM app.account WHERE id=$1`(env.accounts.cashId)로 원래 값을 읽어 두고, `UPDATE app.account SET valid_from=($1::date + 1) WHERE id=$2` 에 body.posting_date 와 cashId 를 넣는다. 기존 단언 그대로(400 이상 500 미만, counts 불변). 시험 뒤 원래 valid_from 으로 되돌린다(expired 변형 :50 과 같은 위치).
2. tests/pg/fixtures/seed.ts:113-115 의 CURRENT_DATE 세 곳을 '2020-01-01' 로 바꾼다.
3. 검증(포그라운드, 다른 PG 검증과 겹치지 않게 Postgres 127.0.0.1:5432 확인 후): npx vitest run -c vitest.pg.config.mts tests/pg/pgr3_5_flow.test.ts tests/pg/w4_f_journal.test.ts, 그다음 npx vitest run -c vitest.pg.config.mts 전체. 요약 줄 원문을 REPORT_PGR29-LG.md 끝 "2절 검증" 에.
### 2절 금지
- src/server/finance/w4/write.ts:15-17 의 유효기간 검사 수정·완화.
- pgr3_5_flow.test.ts:74,109 의 날짜를 오늘 날짜 계산으로 바꿔 우회하는 것(seed 가 원인이다).
- 'not-yet-valid' 변형에서 단언을 빼거나 counts 비교를 생략하는 것.
