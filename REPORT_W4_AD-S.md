# REPORT: W4 기반 AD-S 관리자 인증 통일 (attempt 4 보정 완료)

## 1. 개요 및 요약
- **목적**: 관리자 앱(`apps/admin`)의 이원화된 인증 입구(`src/lib/api-auth.ts`, `src/lib/auth/verifyAdmin.ts`)와 로그인/MFA를 Supabase 서명 검증 및 Postgres 플랫폼 운영자 신원(`app.platform_operator`, `app.resolve_identity`)으로 단일 통일하고, 2차/3차 검수 지적 사항 및 4차 보정(외래키 인덱스 누락 2건 해소)을 완전 보정.
- **결과**:
  - `db/migrations/0035_operator_audit.sql`: `app.operator_audit` WORM 테이블(UPDATE/DELETE 원천 차단 트리거, cobil_app 직접 SELECT 권한 박탈, 외래키 `operator_id` 및 `company_id` 인덱스 2개 추가), `app.record_operator_audit`, `app.operator_company_context`, `app.operator_totp_rate_limit` 마이그레이션 생성 및 실제 PG 적용.
  - `SYSTEM_ACTOR` 감사 통일: `operatorAudit.ts`의 시스템 실행기 차단을 해제하고 `operatorId = NULL`로 `app.operator_audit`에 원자적 기록 완료. `expire-subscriptions/route.ts` 쓰기 커밋 뒤 감사 실패 시 500을 내지 않고 경고 후 자동승인 흐름을 계속 유지.
  - 쿠키 same-origin 검사: `authenticateOperator` 한 곳에서 쿠키 인증 시 비(非) GET/HEAD 요청에 대해 `requireSameOrigin`을 강제 적용하여 타 출처 POST 시 즉각 403 `AUTH_FORBIDDEN` 차단(부수효과 0). Bearer 인증은 영향 없음.
  - TOTP 보안: DB 기반 rate-limit 함수(`verify_totp_rate_limit`, `record_totp_result`)를 통해 10회 연속 실패 시 15분 계정 잠금(429 `ACCOUNT_LOCKED`), 동일 30초 스텝 내 재사용 시 즉각 거부(400 `INVALID_CODE`)를 서버 사이드에서 강제.
  - 4차 보정: `0035_operator_audit.sql`의 `app.operator_audit` 외래키 2개(`operator_id`, `company_id`)에 인덱스(`idx_operator_audit_operator_id`, `idx_operator_audit_company_id`)를 추가하여 `tests/pg/fk_index.test.ts`를 포함한 전체 PG 통합 테스트 212개 파일(1,100개 테스트) 100% 통과(exit 0).
  - 200줄 래칫 및 전 하네스 가드(line, client-secret, kst, error-leak, i18n, audit) 100% 통과.

---

## 2. 두 입구 판정표 (api-auth vs auth/verifyAdmin)

| 입력 조건 | api-auth.ts (`verifyAdmin`) | auth/verifyAdmin.ts (`verifyAdmin`) | 판정 일치 |
|---|---|---|:---:|
| 토큰 누락 / 공백 | 401 `AUTH_MISSING` | throws OperatorError(401, `AUTH_MISSING`) | ✅ 일치 |
| 정적 비밀 Bearer 토큰 | 401 `AUTH_INVALID` | throws OperatorError(401, `AUTH_INVALID`) | ✅ 일치 |
| 서명 위조 / 만료 / 잘못된 ISS/AUD | 401 `AUTH_INVALID` | throws OperatorError(401, `AUTH_INVALID`) | ✅ 일치 |
| 고객 회사 일반 직원 (회원 권한만 있음) | 403 `AUTH_FORBIDDEN` | throws OperatorError(403, `AUTH_FORBIDDEN`) | ✅ 일치 |
| 위조된 클라이언트 claim (`role: admin`) | 403 `AUTH_FORBIDDEN` | throws OperatorError(403, `AUTH_FORBIDDEN`) | ✅ 일치 |
| DB에 존재하지 않는 운영자 UUID | 403 `AUTH_FORBIDDEN` | throws OperatorError(403, `AUTH_FORBIDDEN`) | ✅ 일치 |
| 정지된 운영자 (`status: SUSPENDED`) | 403 `AUTH_FORBIDDEN` | throws OperatorError(403, `AUTH_FORBIDDEN`) | ✅ 일치 |
| 활성 운영자 + AAL1 (일반 업무 API 진입) | 403 `AUTH_MFA_REQUIRED` | throws OperatorError(403, `MFA_REQUIRED`) | ✅ 일치 |
| 활성 운영자 + AAL1 + mfaPending=true (비인가 라우트) | 403 `AUTH_MFA_REQUIRED` | throws OperatorError(403, `MFA_REQUIRED`) | ✅ 일치 |
| 활성 운영자 + AAL1 + mfaPending=true (허용 라우트: me, mfa/*) | 200 (최소 프로필/인증 허용) | session 반환 (outcome: `challenge`) | ✅ 일치 |
| 활성 운영자 + AAL2 (`status: ACTIVE`) | 200 (`uid`, `role: admin`, `operatorId`) | session 반환 (`operatorId`, `outcome: ok`) | ✅ 일치 |

---

## 3. 삭제 단언 ↔ 대체 단언 대응표 (파일:줄)

| 이전 삭제 단언 (Attempt 1-2) | 삭제 위치 (구 파일:줄) | 보정 대체 단언 (Attempt 3) | 대체 위치 (신 파일:줄) | 검증 내용 및 방어 사유 |
|---|---|---|---|---|
| 10회 연속 실패 계정 잠금 (429 ACCOUNT_LOCKED) | `apps/admin/src/app/api/admin/mfa/verify/route.test.ts:97-108` | `rejects verify attempt if account is locked by 10 failed attempts (429 ACCOUNT_LOCKED)` | `apps/admin/src/app/api/admin/mfa/mfa.test.ts:121-133` | 10회 실패 시 서버/PG 단에서 15분 잠금 및 429 반환 차단 |
| 실제 PG 연속 실패 잠금 및 스텝 재사용 거부 | N/A (이전 누락) | `(d) TOTP rate limit locks after 10 failures and rejects same step reuse` | `tests/pg/w4_ad_operator_audit.test.ts:153-207` | 실제 PostgreSQL에서 `app.verify_totp_rate_limit` 및 `record_totp_result` 동작 검증 |
| 동일 TOTP 스텝 재사용 거부 | 구 `verifyAdminMfaAttempt` 내부 | `rejects duplicate TOTP verify in the same step (400 INVALID_CODE)` | `apps/admin/src/app/api/admin/mfa/mfa.test.ts:134-146` | 동일 30초 스텝 내 TOTP 코드 재사용 시 400 거부 |
| 크론 감사 실패 시 500 차단 및 중단 | `apps/admin/src/app/api/cron/expire-subscriptions/route.test.ts:144-163` | `감사 기록 실패 시에도 500을 내지 않고 200 반환 및 자동승인이 계속 실행된다` | `apps/admin/src/app/api/cron/expire-subscriptions/route.test.ts:144-165` | 커밋 후 감사 실패가 발생해도 500 중단 없이 후속 자동승인 완료 |
| 크론 SYSTEM_ACTOR 감사 성공 | `apps/admin/src/lib/auth/verifyAdmin.test.ts:121-124` (fails closed로 고정) | `records audit for the trusted SYSTEM_ACTOR runner` & `records SYSTEM_ACTOR cron audit successfully` | `apps/admin/src/lib/auth/verifyAdmin.test.ts:121-124`, `apps/admin/src/server/operatorAudit.test.ts:47-60` | 신뢰된 SYSTEM_ACTOR 실행기의 감사 기록을 PG에 성공적으로 남김 |
| 실제 PG SYSTEM_ACTOR 감사 기록 | N/A (이전 누락) | `(c) SYSTEM_ACTOR audit record succeeds` | `tests/pg/w4_ad_operator_audit.test.ts:126-151` | 실제 PG `app.operator_audit` 테이블에 `operator_id = NULL` 로 감사 기록 적재 |
| 쿠키 CSRF / same-origin 방어 | N/A (이전 누락) | `operatorAuth: same-origin protection on cookie authentication` (5종 단언) | `apps/admin/src/server/operatorAuth.test.ts:39-115` | 다른 출처 POST 403 + 부수효과 0, 같은 출처 POST 통과, Bearer 영향 없음 |
| 실제 PG 함수 미존재(null) 단언 | `tests/pg/w4_ad_operator.test.ts:146-148` (context: null, audit: null) | `succeeds on the real operator context and audit functions` | `tests/pg/w4_ad_operator.test.ts:146-160` | 0035 마이그레이션 적용 후 실제 등록 함수 및 200 정상 반환 단언으로 보정 |

---

## 4. 자격증명 보안 및 남은 Firebase 경로 (AD-U/R 인계)
- **호환 호출부 보장**: `api-auth.ts` 및 `auth/verifyAdmin.ts` 반환 규격 유지, `sessionToken`/`email`은 non-enumerable로 직렬화 원천 차단.
- **수동 백업 코드 및 Reset API**: `POST /api/admin/mfa/backup-codes`, `POST /api/admin/mfa/reset` 모두 501 `RECOVERY_UNSUPPORTED`로 안전하게 차단 유지.
- **관리자 업무 화면/API 전환 인계**: 개별 업무 API/화면의 Firestore 읽기/쓰기 전환은 후속 AD-U 및 AD-R 배치로 인계.

---

## 5. 0035 마이그레이션 적용 SQL 요약 (`db/migrations/0035_operator_audit.sql`)
1. `app.operator_audit`: `id uuid PRIMARY KEY DEFAULT app.uuidv7()`, `operator_id uuid REFERENCES app.platform_operator(id)` (NULL 허용: SYSTEM_ACTOR), `company_id uuid REFERENCES app.company(id)`, `action text`, `succeeded boolean`, `created_at timestamptz`. WORM 트리거(`app.operator_audit_immutable`)로 UPDATE/DELETE 원천 차단. cobil_app 테이블 직접 접근 권한 박탈.
2. `app.record_operator_audit`: SECURITY DEFINER (`search_path = app, pg_temp`). ACTIVE 운영자 또는 SYSTEM_ACTOR(NULL) 감사 기록. `GRANT EXECUTE TO cobil_app`.
3. `app.operator_company_context`: SECURITY DEFINER (`search_path = app, pg_temp`). ACTIVE 운영자에게 허용된 회사의 `{ id, code, name, status }` jsonb 반환. `GRANT EXECUTE TO cobil_app`.
4. `app.operator_totp_rate_limit` & `app.verify_totp_rate_limit`, `app.record_totp_result`: SECURITY DEFINER (`search_path = app, pg_temp`). 10회 연속 실패 시 15분 잠금, 30초 동일 스텝 재사용 거부. `GRANT EXECUTE TO cobil_app`.

---

## 6. 최종 기계적 검증 결과 (포그라운드 실행)

### 6-1. TypeScript 타입 검사
- `npx.cmd tsc --noEmit -p apps/admin`: **PASS (exit 0)** — 에러 0건
- `npx.cmd tsc --noEmit`: **PASS (exit 0)** — 에러 0건

### 6-2. Vitest PG 통합 테스트 (`vitest.pg.config.mts`)
- **타겟 검증 명령**: `npx.cmd vitest run -c vitest.pg.config.mts tests/pg/fk_index.test.ts tests/pg/w4_ad_operator_audit.test.ts tests/pg/w4_ad_operator.test.ts`
- **Exit Code**: `0`
- **결과**: `Test Files  3 passed (3) | Tests  15 passed (15)`
  - `tests/pg/fk_index.test.ts` (1 passed — app.operator_audit 외래키 인덱스 2개 확인)
  - `tests/pg/w4_ad_operator_audit.test.ts` (4 passed)
  - `tests/pg/w4_ad_operator.test.ts` (10 passed)

- **PG 전체 검증 명령**: `npx.cmd vitest run -c vitest.pg.config.mts`
- **Exit Code**: `0`
- **PG 전체 요약 줄 원문**:
```text
 RUN  v4.1.12 A:/lanes/pgr16-adsd

 Test Files  212 passed (212)
      Tests  1100 passed (1100)
   Start at  08:53:07
   Duration  455.12s (transform 3.39s, setup 0ms, import 47.17s, tests 372.08s, environment 17ms)
```

### 6-3. Vitest 관리자 앱 및 서버 단위 테스트 (`apps/admin/vitest.config.mts`)
- **명령**: `npx.cmd vitest run -c apps/admin/vitest.config.mts apps/admin/src/server/operatorAuth.test.ts apps/admin/src/server/operatorAudit.test.ts apps/admin/src/lib/api-auth.test.ts apps/admin/src/lib/auth/verifyAdmin.test.ts apps/admin/src/lib/auth/stepUp.test.ts apps/admin/src/lib/auth/blockedAdmin.test.ts apps/admin/src/components/auth/stepUp.logic.test.ts`
- **Exit Code**: `0`
- **결과**: `Test Files  7 passed (7) | Tests  84 passed (84)`
- **MFA 라우트 전체 검증**: `npx.cmd vitest run -c apps/admin/vitest.config.mts apps/admin/src/app/api/admin/mfa/`
- **Exit Code**: `0`
- **결과**: `Test Files  8 passed (8) | Tests  73 passed (73)`

### 6-4. Vitest 크론 4종 테스트 (`apps/admin/vitest.config.mts`)
- **명령**: `npx.cmd vitest run -c apps/admin/vitest.config.mts apps/admin/src/app/api/cron/expire-subscriptions/route.test.ts apps/admin/src/app/api/cron/maintenance-schedule/route.test.ts apps/admin/src/app/api/cron/revenue-snapshot/route.test.ts apps/admin/src/app/api/cron/subscription-invoices/route.test.ts`
- **Exit Code**: `0`
- **결과**: `Test Files  4 passed (4) | Tests  27 passed (27)`

### 6-5. Vitest UI 테스트 (`apps/admin/vitest.auth-ui.config.mts`)
- **명령**: `npx.cmd vitest run --configLoader native -c apps/admin/vitest.auth-ui.config.mts`
- **Exit Code**: `0`
- **결과**: `Test Files  2 passed (2) | Tests  14 passed (14)`

### 6-6. 전 하네스 가드 및 보안 규격 검증
| 검사 항목 | 실행 명령 | 결과 | 상세 |
|---|---|:---:|---|
| 200줄 래칫 (`line-guard`) | `node scripts/harness/line-guard.mjs` | PASS (exit 0) | 200줄 초과 파일 개수: 0 (기준선: 0) |
| 클라이언트 시크릿 가드 | `node scripts/harness/client-secret-guard.mjs` | PASS (exit 0) | 화면 번들 환경변수 및 콘솔 로그 보안 검사 통과 |
| 에러 리크 가드 | `node scripts/harness/error-leak-guard.mjs` | PASS (exit 0) | 에러 원문 노출 매치 건수: 94 (기준선 94 이내) |
| i18n 다국어 자동 적용 | `node scripts/check_i18n.js` | PASS (exit 0) | JSX 하드코딩 459 (기준선 466 이내), 누락 키 0 |
| KST 표준시 가드 | `node scripts/harness/kst-guard.mjs` | PASS (exit 0) | A=69, B=1, C=1 (기준선 이내 개선) |
| npm audit (`audit-guard`) | `node scripts/harness/audit-guard.mjs` | PASS (exit 0) | critical=0, high=0, moderate=29 (래칫 통과) |

---

## 7. 수정한 파일 목록 (`owns` 대조)
모든 변경 파일은 PLAN.md의 `owns` 범위 내에 정확히 위치합니다:
- `db/migrations/0035_operator_audit.sql` (신규: WORM 감사 테이블, 컨텍스트 함수, TOTP 레이트리밋, 외래키 인덱스 2개 `idx_operator_audit_operator_id`, `idx_operator_audit_company_id`)
- `tests/pg/w4_ad_operator_audit.test.ts` (신규: PG 실제 감사/WORM/컨텍스트/TOTP 잠금 통합 테스트)
- `tests/pg/w4_ad_operator.test.ts` (146-160행: 마이그레이션 적용 후 정상 등록 및 200 응답 단언 보정)
- `apps/admin/src/server/operatorAudit.ts` (SYSTEM_ACTOR 감사 허용 및 operatorId NULL 지원)
- `apps/admin/src/server/operatorAudit.test.ts` (신규: SYSTEM_ACTOR 및 운영자 감사 단위 테스트)
- `apps/admin/src/server/operatorAuth.ts` (쿠키 인증 비 GET/HEAD 요청에 requireSameOrigin 적용)
- `apps/admin/src/server/operatorAuth.test.ts` (신규: 쿠키 same-origin 방어 및 Bearer 통과 5종 테스트)
- `apps/admin/src/lib/auth/operatorProfile.ts` (TOTP 10회 실패 잠금 및 30초 동일 스텝 재사용 방어 연결)
- `apps/admin/src/app/api/admin/mfa/mfa.test.ts` (TOTP 429 잠금 및 400 재사용 거부 단언 추가)
- `apps/admin/src/app/api/cron/expire-subscriptions/route.ts` (쓰기 커밋 뒤 감사 실패 시 500 중단 없이 계속 실행)
- `apps/admin/src/app/api/cron/expire-subscriptions/route.test.ts` (감사 실패 시 200 반환 및 자동승인 계속 실행 단언 갱신)
- `apps/admin/src/lib/auth/verifyAdmin.test.ts` (SYSTEM_ACTOR 감사 성공 단언 갱신)
- `REPORT_W4_AD-S.md` (단언 대응표 및 attempt 3 최종 검증 결과 반영)
