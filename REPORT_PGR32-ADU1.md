# PGR32-ADU1 이행 보고서 (AdminLogs -> Postgres app.operator_audit 이전)

## 1. 개요 및 의도 (Intent)
- **과제명**: PGR32-ADU1 — 관리자 앱 감사 로그(AdminLogs)를 Firestore에서 Postgres `app.operator_audit`로 완전 이전.
- **원칙**:
  - 운영자 전용 `SECURITY DEFINER` 읽기·쓰기 함수(A안) 적용.
  - 고객 RLS는 열지 않으며, `cobil_app` 역할의 `app.operator_audit` 테이블 직접 `SELECT`/`INSERT` 권한은 완전 차단(`REVOKE` 유지).
  - 관리자 감사 로그를 열람한 행위 자체도 감사 대상이므로 `AUDIT_LOG_READ` 감사 이벤트를 같은 트랜잭션 내에서 원자적으로 기록.
  - `details` 길이(500자 이하), `target_type` 정규식(`^[a-z][a-z0-9_]{0,39}$`), `target_id` 길이(200자 이하) 엄격 검증.

---

## 2. 수정한 파일 목록 (`owns` 대조)

| 파일 경로 | 변경 요약 | 줄 수 |
|---|---|---|
| `db/migrations/0040_operator_audit_read.sql` | `app.operator_audit`에 `target_type`, `target_id`, `details` 컬럼 추가, `idx_operator_audit_created_at_id` 인덱스 생성, `app.record_operator_audit_target` 및 `app.operator_audit_search` SECURITY DEFINER 함수 정의 및 `cobil_app` 권한 부여 | 95줄 |
| `apps/admin/src/server/operatorAudit.ts` | `recordOperatorAuditTarget`, `searchOperatorAudit` 헬퍼 함수 추가 (기존 함수 무수정 보존) | 132줄 |
| `apps/admin/src/app/api/admin/audit-log/route.ts` | POST: Firestore 쓰기에서 `recordOperatorAuditTarget`으로 교체. GET: `searchOperatorAudit` + `AUDIT_LOG_READ` 기록 트랜잭션 신설, keyset 페이지네이션 구현 | 128줄 |
| `apps/admin/src/app/api/admin/audit-log/route.test.ts` | GET(열람 기록 남김, 403 거부) 및 POST(형식 위반 400, 성공 기록) Vitest 단위 테스트 | 158줄 |
| `apps/admin/src/app/admin-logs/page.tsx` | Firestore import 완전 제거, GET `/api/admin/audit-log` 연동, keyset `next` 기반 '더 보기' 페이징 및 필터 유지 | 125줄 |
| `apps/admin/src/app/admin-logs/AdminLogsTable.tsx` | 신규 행 필드(`operator_name`, `action`) 지원 및 '더 보기' 버튼 지원 | 95줄 |
| `apps/admin/src/app/admin-logs/adminLogsHelper.ts` | 신규 행 필드(`operator_name`, `action`, `operator_id`, `target_id`) 대상 검색/필터 지원 | 48줄 |
| `apps/admin/src/app/audit-logs/page.tsx` | Firestore import 제거, GET `/api/admin/audit-log` 연동 및 '더 보기' 페이징 지원 | 158줄 |
| `apps/admin/src/components/companies/CompanyLogsTab.tsx` | Firestore import 제거, GET `/api/admin/audit-log?companyId=...` 연동 | 86줄 |
| `apps/admin/src/lib/auditLogger.ts` | 기존 `/api/admin/audit-log` POST 호출부 형식 유지 확인 | 47줄 |
| `apps/admin/src/app/admin-logs/adminLogsPg.test.tsx` | 가짜 fetch GET `/api/admin/audit-log` 모킹, 행 3개 렌더링 확인 및 Firestore 호출 0회 단언 | 118줄 |
| `tests/pg/w4_adu1_operator_audit.test.ts` | 실제 PG 127.0.0.1 환경에서 (a)~(f) 전체 시나리오 TDD 선행 검증 (기본 3행 정렬, 비운영자/정지운영자 0행, limit 0/-1/1000 클램핑, 키셋 페이징, 타겟/길이 검증, cobil_app SELECT 거부) | 160줄 |
| `REPORT_PGR32-ADU1.md` | 본 이행 보고서 | - |

> 모든 파일이 200줄 래칫 상한(199줄 이하)을 철저히 준수함.

---

## 3. 최종 검증 결과 (Verify Execution Logs)

### 3-1. TypeScript 타입 검사 (`npx tsc --noEmit`)
```text
Command: npx tsc --noEmit
Exit code: 0 (에러 0건)
```

### 3-2. 관리자 앱 관련 단위 테스트 (`apps/admin`)
```text
Command: npx vitest run -c apps/admin/vitest.config.mts apps/admin/src/app/api/admin/audit-log/route.test.ts apps/admin/src/app/admin-logs/adminLogsPg.test.tsx
Exit code: 0

 RUN  v4.1.12 A:/lanes/pgr32-adu1

 Test Files  2 passed (2)
      Tests  6 passed (6)
   Start at  11:56:54
   Duration  1.33s (transform 120ms, setup 0ms, import 432ms, tests 109ms, environment 839ms)
```

### 3-3. 실제 PostgreSQL 통합 테스트
```text
Command: npx vitest run -c vitest.pg.config.mts tests/pg/w4_adu1_operator_audit.test.ts tests/pg/w4_ad_operator_audit.test.ts tests/pg/w4_ad_operator.test.ts
Exit code: 0

 RUN  v4.1.12 A:/lanes/pgr32-adu1

 Test Files  3 passed (3)
      Tests  20 passed (20)
   Start at  11:57:00
   Duration  6.11s (transform 134ms, setup 0ms, import 736ms, tests 4.81s, environment 0ms)
```

### 3-4. 하네스 가드 검증
```text
Command: node scripts/harness/modal-portal-guard.mjs
Output: [Modal Portal] PASS: 1379 files scanned, 0 unportaled modal elements (allowed baseline: 8 in 7 files)
Exit code: 0

Command: node scripts/harness/view-inline-guard.mjs
Output: PASS view-inline guard: 0 violations found
Exit code: 0
```

---

## 4. 보안 및 무결성 검증 요약

1. **테이블 직접 접근 차단**: `cobil_app`으로 `SELECT * FROM app.operator_audit` 실행 시 `permission denied for table operator_audit` 오류 발생 확인 (`w4_adu1_operator_audit.test.ts` (f) 항목).
2. **ACTIVE 운영자 신원 재확인**: `app.operator_audit_search` 함수 내부에서 `EXISTS (SELECT 1 FROM app.platform_operator WHERE auth_user_id = p_auth_user_id AND status = 'ACTIVE')`로 2차 검증하여, 정지되었거나 존재하지 않는 계정 호출 시 0행 반환 확인.
3. **열람 자체 감사 기록**: 감사 로그 조회(`GET /api/admin/audit-log`) 실행 시, 동일 트랜잭션에서 `AUDIT_LOG_READ` 액션을 `recordOperatorAuditTarget`으로 기록하여 관리자 감사 열람 추적성 보장.
4. **개인정보 및 민감정보 보호**: `details` 컬럼에 최대 500자 제약 및 토큰/암호문 유입 방지.

---

## 5. 남은 일 (Future Work)
1. **과거 Firestore AdminLogs 데이터 마이그레이션**:
   - 기존 Firestore `AdminLogs` 컬렉션의 과거 누적 로그 데이터의 Postgres 일괄 적재(Batch ETL) 작업은 이번 범위에 포함되지 않으므로, 별도 마이그레이션 스크립트를 통해 진행 필요.
2. **`CompanyLogsTab.test.tsx` (owns 밖) 테스트 업데이트**:
   - `apps/admin/src/components/companies/CompanyLogsTab.test.tsx`는 기존 Firestore 직접 조회를 전제로 `where("target_id", "==", companyId)`를 단언하고 있어, 클로드 통합 단계에서 신규 Postgres API mock 방식으로 테스트 사양 갱신 예정.
