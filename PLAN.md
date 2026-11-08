---
intent: PGR12-BUILD2 — 통합 하네스의 남은 거짓·진짜 실패를 닫는다. ① 빌드가 R2 비밀키 없이도 되게(옛 업로드 라우트가 모듈 최상위에서 throw) + 같은 유형 재발 방지 시험 ② 하네스가 무거운 게이트를 동시에 돌려 시간 초과로 거짓 실패(PG·UI·coverage 시험 3건은 단독 재실행 시 통과).
risk: medium
bundle: 같은 목표(통합 하네스 exit 0)의 빌드 보정과 하네스 실행 순서를 한 계약으로 묶음
owns:
  - src/app/api/assets/upload-url/route.ts
  - src/app/api/assets/upload-url/*.test.ts
  - src/app/api/__tests__/no-toplevel-env-throw.test.ts
  - scripts/harness.mjs
  - scripts/harness/*.test.mjs
  - REPORT_PGR12-BUILD2.md
owns_source: 클로드 확인(11-08 17:50) — A:/lanes/_int13_harness.log(빌드 전용 폴더 A:/lanes/pgr-build @f1362b52): build 실패 원인 "Failed to collect configuration for /api/assets/upload-url — R2 storage credentials are not configured", 원천 src/app/api/assets/upload-url/route.ts:11~13 모듈 최상위 throw. 실패 시험 3건(tests/pg/list_query_plan.test.ts, src/lib/inventory/applyStockChange.callers.test.ts, src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx)은 단독 재실행 시 각각 5·6·4건 통과 — 하네스가 scripts/harness.mjs:156 Promise.all 로 20게이트를 동시에 돌려 PG 1028초·typecheck 375초 등 과부하로 시간 초과. git grep 결과 모듈 최상위 env throw 를 가진 route.ts 는 이 파일 1개.
verify: npx tsc --noEmit -p . && npx vitest run src/app/api/assets src/app/api/__tests__ && node --test scripts/harness/*.test.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/client-secret-guard.mjs && git diff --quiet HEAD -- db tests src/server scripts/harness/baseline.json
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 기존 시험 단언 삭제·완화 금지, 기준선 파일 완화 금지, 시간 초과 값을 늘려서 때우지 마라(근본 원인은 동시 실행).

## 할 일 1번 — 실패하는 시험 먼저
- `src/app/api/__tests__/no-toplevel-env-throw.test.ts`: src/app/api 아래 모든 route.ts 를 읽어 **모듈 최상위**(함수 밖)에서 `process.env` 를 검사해 throw 하는 코드가 있으면 실패(정적 검사, 시험 파일 제외). 지금은 upload-url 때문에 실패해야 한다.
- upload-url 시험: R2 env 없이 모듈 import 가 throw 하지 않고, 요청하면 503(설정 누락, 사람이 읽는 한국어 문구, 내부 값 노출 없음).

## 할 일
2. upload-url route: S3 클라이언트를 요청 처리 안에서 지연 생성, env 누락 시 503. 인증·나머지 동작은 그대로.
3. 하네스 실행 순서: 가벼운 정적 게이트는 지금처럼 병렬, 무거운 게이트(coverage·build·pg·ui·typecheck·typecheck:strict)는 **한 번에 하나씩**(또는 동시 2개 상한 — 이 PC 코어 수 기준으로 판단해 REPORT 에 근거). 결과 표·SKIP 규칙·exit 코드는 그대로. `scripts/harness/` 에 순서 결정 함수 시험(무거운 게이트가 동시에 3개 이상 돌지 않음)을 추가.
4. verify 포그라운드. REPORT: 실패 먼저, 바꾼 것, 하네스 전체 예상 소요(측정 가능하면 측정).
