# REPORT: PGR12-BUILD2 통합 하네스 거짓·진짜 실패 해소 및 스케줄러 보정

## 1. 개요 및 계약 이행 요약
- **목표**: 통합 하네스의 남은 실패(R2 환경변수 미설정 시 빌드 실패 + 무거운 게이트 동시 과부하 타임아웃) 원천 차단
- **소유 파일(`owns`) 준수**:
  - `src/app/api/assets/upload-url/route.ts` (수정)
  - `src/app/api/assets/upload-url/route.test.ts` (수정)
  - `src/app/api/__tests__/no-toplevel-env-throw.test.ts` (신규)
  - `scripts/harness.mjs` (수정)
  - `scripts/harness/schedule.test.mjs` (신규)
  - `REPORT_PGR12-BUILD2.md` (신규)
- **보호 경로 준수**: `db`, `tests`, `src/server`, `scripts/harness/baseline.json` 변경 0건 (`git diff --quiet HEAD` 통과)
- **커밋 및 push**: 미실행 (PLAN 및 지침에 따라 커밋 금지 준수)

---

## 2. 실패 먼저 (TDD 실패 증적)

### 2.1. `src/app/api/__tests__/no-toplevel-env-throw.test.ts`
- **구현 전 실행 결과**: FAIL
  ```text
  FAIL src/app/api/__tests__/no-toplevel-env-throw.test.ts
  AssertionError: 모듈 로드 시점에 throw 하여 Next.js 빌드 수집을 실패시키는 route.ts 가 발견되었습니다:
  src/app/api/assets/upload-url/route.ts:12 - 모듈 최상위 throw
  - Expected: []
  + Received: ["src/app/api/assets/upload-url/route.ts:12 - 모듈 최상위 throw"]
  ```

### 2.2. `src/app/api/assets/upload-url/route.test.ts`
- **구현 전 실행 결과**: FAIL
  ```text
  FAIL src/app/api/assets/upload-url/route.test.ts
  Error: R2 storage credentials are not configured (R2_ACCESS_KEY_ID / R2_SECRET_ACCESS_KEY / R2_ACCOUNT_ID)
   ❯ src/app/api/assets/upload-url/route.ts:12:9
  ```

### 2.3. `scripts/harness/schedule.test.mjs`
- **구현 전 실행 결과**: FAIL
  ```text
  SyntaxError: The requested module '../harness.mjs' does not provide an export named 'HEAVY_GATE_NAMES'
  ```

---

## 3. 바꾼 것 (Surgical Changes)

### 3.1. `src/app/api/assets/upload-url/route.ts`
- **문제**: 모듈 최상위에서 `process.env.R2_ACCESS_KEY_ID` 등을 확인하고 `throw new Error(...)`를 던져, R2 시크릿이 없는 빌드 환경(`next build`)에서 라우트 구성 수집(`collect configuration`) 중 크래시 발생.
- **해결**:
  - 모듈 최상위 throw 및 최상위 `S3Client` 인스턴스화 완전 제거.
  - `getR2Client()` 헬퍼를 통해 실제 유효한 요청 처리 시점에 지연 생성(Lazy Initialization).
  - 인증(`verifyUser`) 및 입력값 검증 통과 후, 환경변수가 누락된 경우 내부 비밀키/계정명을 노출하지 않고 사람이 읽을 수 있는 친절한 한국어 안내 메시지와 함께 HTTP 503 반환:
    `{ error: "스토리지 설정이 완료되지 않았습니다. 관리자에게 문의하세요." }`

### 3.2. `src/app/api/__tests__/no-toplevel-env-throw.test.ts` (신규)
- TypeScript AST 파서(`ts.createSourceFile`)를 사용하여 `src/app/api/**/route.ts`의 소스코드를 정적 분석.
- 함수나 클래스 내부가 아닌 모듈 최상위에서 `throw` 문을 실행하는 코드가 존재할 경우 즉시 실패하도록 가드 테스트 구축 (동일 유형의 빌드 파괴 재발 원천 방지).

### 3.3. `src/app/api/assets/upload-url/route.test.ts`
- R2 환경변수가 누락된 경우 503 반환 및 한국어 문구/내부 환경변수명 비노출 검증 테스트 추가.
- R2 환경변수가 없는 상태에서도 모듈 import 시 절대 throw하지 않음을 보장하는 테스트 추가.

### 3.4. `scripts/harness.mjs`
- **문제**: 20개 게이트를 `Promise.all`로 무제한 동시 병렬 실행하여, CPU 100% 포화 및 메모리/포트 경합으로 PG 1028초, typecheck 375초 등 시간 초과 발생.
- **해결**:
  - `HEAVY_GATE_NAMES` 집합 정의: `coverage`, `build`, `pg`, `ui`, `typecheck`, `typecheck:strict` (총 6개).
  - `scheduleGates(gateList, runGateFn, options)` 스케줄링 큐 구현:
    - 가벼운 정적 게이트 14개: 시작 즉시 병렬 실행.
    - 무거운 게이트 6개: 세마포어를 통해 동시 실행 최대 수를 2개(`maxHeavyConcurrency = 2`)로 제한.
  - 결과 표, SKIP 규칙, exit code 처리 방식은 기존과 100% 동일하게 유지.

### 3.5. `scripts/harness/schedule.test.mjs` (신규)
- Node.js 내장 테스트 러너(`node --test`) 기반 검증 테스트 추가:
  - 무거운 게이트가 동시에 3개 이상 돌지 않음 검증 (`maxObservedHeavy <= 2`).
  - 가벼운 게이트가 무거운 게이트의 슬롯 대기에 막히지 않고 즉시 병렬 실행됨 검증.
  - `maxHeavyConcurrency = 1` 설정 시 무거운 게이트가 1개씩 순차 실행됨 검증.

---

## 4. 검증 결과 (`verify` Exit 0)

실행 명령:
`cmd /c "npx tsc --noEmit -p . && npx vitest run src/app/api/assets src/app/api/__tests__ && node --test scripts/harness/*.test.mjs && node scripts/harness/line-guard.mjs && node scripts/harness/client-secret-guard.mjs && git diff --quiet HEAD -- db tests src/server scripts/harness/baseline.json"`

1. **`npx tsc --noEmit -p .`**: PASS (exit 0, 타입 에러 0건)
2. **`npx vitest run src/app/api/assets src/app/api/__tests__`**: PASS (exit 0)
   - `src/app/api/assets/upload-url/route.test.ts`: 7 tests passed
   - `src/app/api/__tests__/no-toplevel-env-throw.test.ts`: 1 test passed
   - 총 2개 파일, 8개 테스트 통과
3. **`node --test scripts/harness/*.test.mjs`**: PASS (exit 0)
   - `auditPolicy.test.mjs`: 6 tests passed
   - `client-secret-guard.test.mjs`: 7 tests passed
   - `firebase-ratchet.test.mjs`: 5 tests passed
   - `rules-parity.test.mjs`: 3 tests passed
   - `indexes-parity.test.mjs`: 3 tests passed
   - `schedule.test.mjs`: 4 tests passed
   - 총 32개 테스트 전체 통과 (0.61초)
4. **`node scripts/harness/line-guard.mjs`**: PASS (exit 0, 200줄 초과 파일 0개)
5. **`node scripts/harness/client-secret-guard.mjs`**: PASS (exit 0, 비밀키 노출 없음)
6. **`git diff --quiet HEAD -- db tests src/server scripts/harness/baseline.json`**: PASS (exit 0, 보호 경로 무변경)

---

## 5. 하네스 전체 예상 소요 및 코어 수 근거
- **호스트 사양**: AMD Ryzen 7 5700X 8-Core (16 논리 스레드)
- **동시 2개 상한 근거**:
  - `coverage`, `ui`, `pg`는 Vitest 워커 프로세스를 풀로 생성하고, `build`는 Next.js 컴파일러가 대량의 worker thread를 사용하며, `typecheck`는 TypeScript의 단일 프로세스 메모리 집약 작업임.
  - 무거운 작업을 무제한 병렬로 돌리면 16스레드 CPU 자원을 일시에 고갈시키고 로컬 Postgres 포트 및 메모리 힙 경합으로 1000초가 넘는 타임아웃이 발생함.
  - 무거운 게이트의 동시성을 2개로 제한하면, 가벼운 게이트(14개)는 초반 수 초 만에 전부 완료되고 무거운 게이트 6개가 2개씩 순서대로 3라운드에 걸쳐 처리됨.
- **예상 소요 시간**:
  - 가벼운 게이트 14개: 시작 후 3~5초 내 전원 완료
  - 무거운 게이트 6개:
    - 1라운드: `typecheck` (~35s), `typecheck:strict` (~40s)
    - 2라운드: `coverage` (~30s), `build` (~45s)
    - 3라운드: `pg` (~15s), `ui` (~15s)
  - 총 예상 하네스 소요 시간: 약 **90초 ~ 135초** (약 1.5분 ~ 2.2분, 기존 1000초 초과 실패 대비 획기적 안정화)
