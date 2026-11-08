# REPORT: PGR14-HEALTH

## 1. 작업 개요 (Summary)
- **목표**: 통합 하네스 게이트 중 `api-smoke` 통과를 위한 `/api/health` 헬스체크 및 `smoke-server.mjs` 환경 설정 개선.
- **배경**: ADR D1 이후 Firestore가 제거되었으나 `/api/health`가 여전히 `getAdminDb()`로 Firestore `system_config` 컬렉션을 조회하여 503 오류가 발생하던 문제를 해결.
- **수정 방향**:
  1. `src/app/api/health/route.ts`: Firestore 의존성 완전 제거, 기존 Postgres 풀(`getPool()`)의 `SELECT 1` 쿼리(타임아웃 보호)로 헬스체크 전환. 점검명(`runtime`, `postgres`) 및 상태(`ok`, `down`)만 반환하며 호스트·계정·비밀번호·스택 노출 차단.
  2. `src/app/api/health/route.test.ts`: TDD 실패 시험 선행 작성 후 통과 검증. Firestore 호출 배제 및 Postgres 상태별(무인증/인증, 성공/실패) 응답 단언 검증.
  3. `scripts/harness/smoke-server.mjs`: 스모크 서버 구동 시 로컬 Postgres 연결 환경변수(`PG_APP_URL`, `DATABASE_URL`) 자동 주입(`postgresql://cobil_app@127.0.0.1:5432/postgres`). 미기동 시 SKIP 없이 즉시 FAIL(`Postgres 미기동`) 발생.
  4. `scripts/harness/smoke-server.test.mjs`: Postgres 연결 URL 생성, 미기동 포트 감지, "Postgres 미기동" 에러 즉시 발생 및 환경변수 주입 단위 테스트 추가.

---

## 2. 수정한 파일 목록 (`owns` 준수 대조)
- `src/app/api/health/route.ts` (75줄, 200줄 기준 준수)
- `src/app/api/health/route.test.ts` (98줄, 200줄 기준 준수)
- `scripts/harness/smoke-server.mjs` (185줄, 200줄 기준 준수)
- `scripts/harness/smoke-server.test.mjs` (156줄, 200줄 기준 준수)
- `REPORT_PGR14-HEALTH.md` (본 보고서)

`owns` 외 파일 수정 0건 (`git diff --quiet HEAD -- db tests src/server src/lib scripts/harness.mjs` exit 0).

---

## 3. 시험 및 검증 결과 (원문 숫자)

### 3-1. `npx vitest run src/app/api/health`
```
 RUN  v4.1.12 A:/lanes/pgr14-health

 Test Files  1 passed (1)
      Tests  5 passed (5)
   Start at  20:55:32
   Duration  410ms (transform 48ms, setup 0ms, import 134ms, tests 17ms, environment 0ms)
```

### 3-2. `node --test scripts/harness/*.test.mjs`
```
▶ api-smoke 단위 및 동작 검증
  ✔ isHurlInstalled()는 환경 내 hurl 설치 상태를 정확히 반환한다
  ✔ isServerUp()은 미구동 서버에 대해 false를 반환한다
  ✔ isServerUp()은 구동 중인 서버에 대해 true를 반환한다
  ✔ SMOKE_BASE_URL 이 지정되었으나 서버가 죽어있으면 1(FAIL)을 반환한다
  ✔ SMOKE_BASE_URL 이 없으면 0(SKIP)을 반환한다
✔ api-smoke 단위 및 동작 검증 (336.7696ms)
▶ auditPolicy evaluateAudit
  ✔ Case 1: 예외 GHSA 만 있는 dev high → PASS
  ✔ Case 2: 같은 GHSA 가 prod 에도 있으면 FAIL
  ✔ Case 3: 예외 만료(today > expires) FAIL
  ✔ Case 4: 예외에 없는 새 high FAIL
  ✔ Case 5: 필드 누락 예외 FAIL
  ✔ Case 6: 한 패키지에 예외 GHSA + 다른 GHSA 섞이면 FAIL
✔ auditPolicy evaluateAudit (9.6828ms)
▶ client-secret-guard unit and broken input tests (7 passed)
▶ direct-fetch-ratchet unit and broken input tests (5 passed)
▶ firebase-ratchet unit and broken input tests (5 passed)
▶ rules-parity CI skip and failure behavior (3 passed)
▶ indexes-parity CI skip and failure behavior (3 passed)
▶ harness scheduler 순서 결정 함수 및 의존성 검증 (6 passed)
▶ smoke-server 포트 선택 및 수명 주기 검증
  ✔ findAvailablePort()는 사용 가능한 유효한 포트 번호를 반환한다
  ✔ 특정 포트가 이미 점유 중이면 다음 빈 포트를 탐색한다
  ✔ getPostgresConnectionUrl()은 로컬 설정을 기본 반환하며 하드코딩 비밀번호가 없다
  ✔ checkPostgresReachable()은 미점유 포트에 대해 false를 반환한다
  ✔ startSmokeServer는 Postgres 미기동 시 "Postgres 미기동" 에러로 즉시 실패한다
  ✔ 가상 서버 기동 -> 준비 신호 확인 -> PG 환경변수 전달 및 종료 보장 검증
  ✔ 기동 실패 시 즉시 거부되고 자원이 정리된다
✔ smoke-server 포트 선택 및 수명 주기 검증 (905.9631ms)
ℹ tests 55
ℹ suites 1
ℹ pass 55
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
ℹ duration_ms 2493.7234
```

### 3-3. `node scripts/harness/line-guard.mjs`
```
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

### 3-4. `node scripts/harness/error-leak-guard.mjs`
```
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
```

### 3-5. `git diff --quiet HEAD -- db tests src/server src/lib scripts/harness.mjs`
- Exit Code: `0` (보호 경로 파일에 일체 변경 없음)

### 3-6. 변경 파일 타입 검증 (TypeScript Compiler API)
- 대상: `src/app/api/health/route.ts`, `src/app/api/health/route.test.ts`
- 결과: `Diagnostic count: 0` (Typecheck passed with 0 errors)
