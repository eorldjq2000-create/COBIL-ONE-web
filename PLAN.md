---
intent: PGR14-HARN — 통합 하네스 20게이트를 전부 실제로 돌게 한다. 18 PASS 상태에서 남은 것: ui 는 하네스 안에서 vitest 워커 시작 시간 초과(단독 재실행 70파일 223건 통과), api-smoke 는 실행 중 서버(localhost:3000)가 없어 SKIP. 그리고 SECFIX3 가 만든 직접 fetch 래칫을 게이트로 등록.
risk: low
bundle: 하네스 실행 환경 3건(서버 기동·무거운 게이트 직렬화·래칫 등록)을 한 계약으로 묶음
owns:
  - scripts/harness.mjs
  - scripts/harness/api-smoke.mjs
  - scripts/harness/*.test.mjs
  - scripts/harness/smoke-server.mjs
  - REPORT_PGR14-HARN.md
owns_source: 클로드 확인(11-08 19:30) — A:/lanes/_int14_harness.log(빌드 전용 폴더 @e5aa4393): 18 PASS, ui FAIL 원인 "vitest-pool Failed to start forks worker ... Timeout waiting for worker", 단독 재실행 A:/lanes/_int14_ui.log 70파일 223건 통과. api-smoke SKIP 은 scripts/harness/api-smoke.mjs:12 SMOKE_BASE_URL 기본 localhost:3000 에 서버 없음. BUILD2 가 무거운 게이트 동시 상한 2(scripts/harness.mjs HEAVY_GATE_NAMES). 직접 fetch 래칫 scripts/harness/direct-fetch-ratchet.mjs 는 SECFIX3 에서 생겼지만 게이트 미등록(REPORT_PGR13-SECFIX3.md).
verify: node --test scripts/harness/*.test.mjs && node scripts/harness/direct-fetch-ratchet.mjs && node scripts/harness/line-guard.mjs && git diff --quiet HEAD -- src db tests scripts/harness/baseline.json scripts/harness/direct-fetch-baseline.json
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. src·db·tests 수정 금지. 기준선 완화 금지. 시간 초과 값을 늘려서 때우지 마라.

## 할 일
1. 무거운 게이트 동시 상한을 1 로(직렬). 게이트 순서는 빠른 실패가 먼저 나오게(typecheck → pg → ui → coverage → build).
2. api-smoke: 하네스가 build 게이트 성공 뒤 `next start`(빌드 산출물)를 빈 포트로 스스로 띄우고, 준비 신호를 기다린 뒤 SMOKE_BASE_URL 로 넘겨 api-smoke 를 돌리고 끝나면 반드시 종료(실패해도). build 가 실패했으면 api-smoke 는 SKIP 이 아니라 FAIL("build 실패로 실행 불가"). 서버 기동 로직은 `scripts/harness/smoke-server.mjs` 로 분리하고 시험(포트 선택·종료 보장).
3. direct-fetch-ratchet 을 gates 에 등록.
4. 하네스 자체 시험 추가·통과. REPORT: 바뀐 것, 예상 소요, 남은 위험.
