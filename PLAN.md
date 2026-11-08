---
intent: PGR14-HEALTH — 통합 하네스 21게이트 중 마지막 실패(api-smoke)를 닫는다. /api/health 가 아직 Firestore 연결을 점검해(ADR D1 로 Firestore 없음) 항상 503. Postgres 연결 점검으로 바꾸고, 하네스 스모크 서버가 로컬 Postgres 를 쓰게 한다.
risk: low
bundle: 하네스 마지막 게이트를 위한 상태 확인 라우트·스모크 서버 환경 묶음(같은 실패 원인)
owns:
  - src/app/api/health/route.ts
  - src/app/api/health/route.test.ts
  - scripts/harness/smoke-server.mjs
  - scripts/harness/smoke-server.test.mjs
  - REPORT_PGR14-HEALTH.md
owns_source: 클로드 확인(11-08 20:30) — A:/lanes/_int15_harness.log 66~85행: api-smoke 가 tests/smoke/health.hurl:6 에서 GET /api/health 200 기대, 실제 503. src/app/api/health/route.ts:2·13~21 이 getAdminDb() 로 Firestore system_config 를 읽어 실패 시 503, :41 은 DATABASE_URL 존재만 확인. 스모크 서버 env 는 scripts/harness/smoke-server.mjs:141~145.
verify: npx tsc --noEmit -p . && npx vitest run src/app/api/health && node --test scripts/harness/*.test.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/error-leak-guard.mjs && git diff --quiet HEAD -- db tests src/server src/lib scripts/harness.mjs
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 기존 시험 단언 삭제·완화 금지. 새 의존성 금지.
먼저 읽을 것: AGENTS.md §0·§2(Postgres 단독), src/server 의 Postgres 풀 함수(getPool 등 — 기존 것 재사용, 새로 만들지 마라).

## 할 일
1. **실패하는 시험 먼저** (route.test.ts): Postgres 가 응답하면 200 `{status:'ok'}` , 연결 실패면 503 — 응답 본문에 연결 문자열·호스트·오류 원문·스택 등 내부 정보가 없다. Firestore(getAdminDb)를 부르지 않는다.
2. route.ts: Firestore 점검 제거, 기존 Postgres 풀로 `select 1`(짧은 시간 제한). 응답은 상태와 점검 항목 이름만(값·주소 금지).
3. smoke-server.mjs: 하네스가 띄우는 서버에 로컬 Postgres 연결 정보를 넘긴다(기존 PG 시험이 쓰는 연결 설정을 재사용 — 하드코딩 비밀번호를 새로 넣지 마라). 로컬 Postgres 가 없으면 api-smoke 는 FAIL("Postgres 미기동") — SKIP 아님.
4. verify 포그라운드. REPORT: 바뀐 것, 시험 결과 원문 숫자.
