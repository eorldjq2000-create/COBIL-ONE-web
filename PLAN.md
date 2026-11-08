---
intent: PGR14-FIX17 — W3 병합 후 통합 하네스 19/21 의 실패 2건을 닫는다. ① error-leak 래칫 94→95(/api/v2/me 가 catch 에서 error.message 를 응답에 직접 붙임) ② PG 게이트의 tests/pg/list_query_plan.test.ts 준비 단계가 60초 제한 초과(8만 행 시드마다 감사 트리거 실행).
risk: low
bundle: 같은 목표(통합 하네스 21/21 회복)의 실패 2건 묶음
owns:
  - src/app/api/v2/me/route.ts
  - src/app/api/v2/me/session/route.ts
  - src/server/http/errors.ts
  - src/server/http/errors.test.ts
  - tests/pg/list_query_plan.test.ts
  - REPORT_PGR14-FIX17.md
owns_source: 클로드 확인(11-08 22:10) — A:/lanes/_int17_harness.log: error-leak "매치 건수 95 (기준선 94)", 늘어난 파일 src/app/api/v2/me/route.ts(1건, :44 HttpError 의 error.message 를 formatErrorResponse 에 전달). 게이트 정규식 scripts/harness/error-leak-guard.mjs:37. PG 실패 "tests/pg/list_query_plan.test.ts Hook timed out in 60000ms", 시드 INSERT 5개 :59·:77·:101·:118·:135~144, 업무 테이블마다 audit_mutation 트리거(0001_init.sql:3886).
verify: npx tsc --noEmit -p . && node scripts/harness/error-leak-guard.mjs && npx vitest run src/server/http && npx vitest run -c vitest.pg.config.mts tests/pg/list_query_plan.test.ts tests/pg/me_profile.test.ts && git diff --quiet HEAD -- scripts db
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 기존 시험 단언 삭제·완화 금지. **기준선 완화 금지, 시간 제한 값 늘리기 금지, 게이트 정규식을 피하려는 변수 이름 바꾸기·문자열 쪼개기 금지**(우회는 실패로 본다).

## 할 일
1. **오류 응답 공통화**: `src/server/http/errors.ts` 에 HttpError 를 응답으로 바꾸는 함수(예: httpErrorResponse(err)) — HttpError 일 때만 그 큐레이션된 메시지를 쓰고, 그 외 예외는 고정 문구 500. /api/v2/me 와 me/session 의 catch 가 이 함수를 쓰게 바꾼다. 시험: HttpError 는 상태·코드·메시지 그대로, 일반 Error 는 원문이 응답에 없음. error-leak 게이트가 94 이하로 돌아와야 한다.
2. **실행 계획 시험 시드 속도**: list_query_plan.test.ts 의 시드 단계에서만 관리자 연결로 `SET LOCAL session_replication_role = replica`(트랜잭션 안, 감사·검증 트리거 생략) 후 대량 INSERT, 끝나면 원복·ANALYZE. 실행 계획 단언은 그대로. 시드 소요 시간을 REPORT 에(전후).
3. verify 포그라운드(Postgres 확인 후). REPORT: 바꾼 것, 시험 결과 원문.
