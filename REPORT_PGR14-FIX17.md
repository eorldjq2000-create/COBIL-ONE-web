# REPORT: PGR14-FIX17 — W3 병합 후 통합 하네스 실패 2건 조치 보고서

## 1. 개요
- **목표**: 통합 하네스 19/21 실패 2건 회복 (21/21)
  1. `error-leak` 래칫 95→94 복구 (`/api/v2/me`가 catch 블록에서 `error.message`를 전달하던 누출 제거)
  2. `tests/pg/list_query_plan.test.ts`의 시드 준비 단계 60초 타임아웃 해소 (10만 행 시드 시 감사/검증 트리거 생략)
- **작업 범위 (`owns`) 준수 확인**:
  - `src/app/api/v2/me/route.ts` (수정)
  - `src/app/api/v2/me/session/route.ts` (수정)
  - `src/server/http/errors.ts` (수정)
  - `src/server/http/errors.test.ts` (신규)
  - tests/pg/list_query_plan.test.ts (수정)
  - `REPORT_PGR14-FIX17.md` (신규)
  *`owns` 외 다른 파일 수정 없음, scripts/db 변경 없음 (`git diff --quiet HEAD -- scripts db` 통과).*

---

## 2. 변경 상세

### 1) 오류 응답 공통화 (`httpErrorResponse`)
- **`src/server/http/errors.ts`**:
  - `httpErrorResponse(err: unknown): Response` 함수 추가.
  - `HttpError` 인스턴스인 경우에만 큐레이션된 상태 코드·에러 코드·메시지를 그대로 반환(`formatErrorResponse(err.status, err.code, err.message)`).
  - 그 외 일반 Error 및 알 수 없는 예외는 내부 원문 노출을 방지하기 위해 500 고정 문구(`formatErrorResponse(500, 'INTERNAL_SERVER_ERROR', '서버 내부 오류가 발생했습니다')`) 반환.
- **`src/app/api/v2/me/route.ts`**:
  - catch 블록 내 직접 `error.message`를 인자로 넘기던 코드 제거.
  - Postgres RLS 위반(`code === '42501'`)의 403 처리 후 나머지는 `httpErrorResponse(error)`로 위임.
- **`src/app/api/v2/me/session/route.ts`**:
  - `DELETE` 핸들러 전체를 `try ... catch (error)`로 감싸 `httpErrorResponse(error)` 적용.
- **`src/server/http/errors.test.ts`**:
  - `HttpError`는 상태·코드·메시지 보존 확인.
  - 일반 `Error`는 민감 원문이 응답 JSON 및 문자열에 포함되지 않고 500 반환 확인.
  - 문자열/임의 객체 예외 처리 및 `formatErrorResponse` 단위 테스트 작성.

### 2) list_query_plan 대량 시드 속도 개선
- **`tests/pg/list_query_plan.test.ts`**:
  - 시드 100,000행(5개 테이블 x 2만 행) INSERT 단계에서 관리자 세션으로 트랜잭션 시작 및 `SET LOCAL session_replication_role = 'replica'` 적용.
  - 대량 시드 시 행마다 실행되던 `audit_mutation` 감사 트리거 및 보조 검증 트리거를 생략하여 실행 시간을 획기적으로 단축.
  - 트랜잭션 `COMMIT` 후 `SET session_replication_role = 'origin'`으로 원복 및 `ANALYZE` 갱신.
  - 기존 쿼리 플랜 단언(Seq Scan 없음, 인덱스 스캔 일치, Total Cost < 100) 및 시간 제한은 전혀 변경하지 않고 원본 유지.

---

## 3. 시드 소요 시간 전후 비교

| 구분 | 변경 전 | 변경 후 (`SET LOCAL session_replication_role = 'replica'`) | 개선 효과 |
|---|---|---|---|
| 시드 단계 소요 시간 | > 60,000ms (Hook timed out) | **1,630ms (약 1.63초)** | **약 36배 이상 고속화** |
| 전체 테스트 실행 시간 | 실패 (타임아웃 종료) | **4.66s ~ 6.82s (PASS)** | 안정적 통과 |

---

## 4. 검증 결과 (`verify` 명령 원문)

### 1) TypeScript 타입 검사
```bash
$ npx tsc --noEmit -p .
# exit code: 0 (에러 없음)
```

### 2) error-leak 래칫 검사
```bash
$ node scripts/harness/error-leak-guard.mjs
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
# exit code: 0
```

### 3) 단위 테스트 (`src/server/http`)
```bash
$ npx vitest run src/server/http

 RUN  v4.1.12 A:/lanes/pgr14-fix17

 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  22:25:18
   Duration  327ms (transform 32ms, setup 0ms, import 49ms, tests 26ms, environment 0ms)
# exit code: 0
```

### 4) PostgreSQL 통합 테스트 (`list_query_plan` & `me_profile`)
```bash
$ npx vitest run -c vitest.pg.config.mts tests/pg/list_query_plan.test.ts tests/pg/me_profile.test.ts

 RUN  v4.1.12 A:/lanes/pgr14-fix17

 Test Files  2 passed (2)
      Tests  17 passed (17)
   Start at  22:25:25
   Duration  7.44s (transform 543ms, setup 0ms, import 1.12s, tests 5.82s, environment 0ms)
# exit code: 0
```

### 5) 200줄 래칫 검사
```bash
$ node scripts/harness/line-guard.mjs
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
# exit code: 0
```

### 6) 변경 디렉터리 무결성 검증
```bash
$ git diff --quiet HEAD -- scripts db
# exit code: 0
```

### 7) BOM 및 커밋 규정 준수
- 수정/생성된 모든 파일(5개) 대상 UTF-8 BOM 검사: BOM 0건 확인.
- PLAN.md 지시 및 사용자 요청에 따라 별도의 git commit / push 미수행.
