# REPORT_W4_Z-S: W4 잔여·운영 Z-S — 설정·감사·보존·지원 (실제 파기는 객체 삭제까지)

## 1. 개요 및 계약 정보
- **Intent**: W4 잔여·운영 Z-S — 설정·감사·보존·지원 — 실제 파기는 객체 삭제까지
- **Risk**: high
- **Bundle**: 보존·법적 보류·파기 승인·객체 삭제와 증명서는 같은 자원 상태를 공유하므로 실제 삭제 성공과 재시도를 한 계약에서 검증해야 한다.
- **작업자**: Antigravity (gemini-3.8-flash-high)
- **작업 일시**: 2026-11-09 (KST)
- **Git Commit / Push**: 계약 및 사용자 지침에 따라 커밋·푸시 미수행 (클로드 검수 및 통합 단계에 위임)

---

## 2. Git 형상 추적 (시작 및 종료 대조)

### 2.1 시작 시점
- `git diff --name-only`: (변경 없음)
- `git status --short`:
  ```
  ?? .handoff-snapshot.json
  ?? _prod_batches/AGY-pgr19-zs-1/
  ?? run1.log
  ```

### 2.2 종료 시점
- `git diff --name-only`:
  ```
  src/app/api/v2/destruction-jobs/[id]/execute/route.ts
  src/app/api/v2/destruction-jobs/route.ts
  ```
- `git status --short` (owns 파일 전수 대조 완료):
  ```
  M src/app/api/v2/destruction-jobs/[id]/execute/route.ts
  M src/app/api/v2/destruction-jobs/route.ts
  ?? src/app/api/v2/operations/access-logs/route.ts
  ?? src/app/api/v2/operations/audit/route.ts
  ?? src/app/api/v2/operations/backups/restore-drills/route.ts
  ?? src/app/api/v2/operations/backups/route.ts
  ?? src/app/api/v2/operations/compliance/route.ts
  ?? src/app/api/v2/operations/destruction-jobs/[id]/status/route.ts
  ?? src/app/api/v2/operations/notices/route.ts
  ?? src/app/api/v2/operations/privacy-requests/route.ts
  ?? src/app/api/v2/operations/settings/route.ts
  ?? src/app/api/v2/operations/support/route.ts
  ?? src/server/destruction/w4/finalize.ts
  ?? src/server/destruction/w4/objects.ts
  ?? src/server/destruction/w4/plan.ts
  ?? src/server/destruction/w4/reserve.ts
  ?? src/server/destruction/w4/schemas.ts
  ?? src/server/destruction/w4/types.ts
  ?? src/server/destruction/w4/worker.ts
  ?? src/server/operations/w4/audit.ts
  ?? src/server/operations/w4/compliance.ts
  ?? src/server/operations/w4/notices.ts
  ?? src/server/operations/w4/privacy.ts
  ?? src/server/operations/w4/schemas.ts
  ?? src/server/operations/w4/settings.ts
  ?? src/server/operations/w4/support.ts
  ?? src/server/operations/w4/types.ts
  ?? tests/e2e/w4/z-server.spec.ts
  ?? tests/pg/w4_z_backup.test.ts
  ?? tests/pg/w4_z_destruction.test.ts
  ?? tests/pg/w4_z_hold_race.test.ts
  ?? tests/pg/w4_z_http.test.ts
  ?? tests/pg/w4_z_support.test.ts
  ?? REPORT_W4_Z-S.md
  ```
- **owns 범위 검증**: 32개 신규/수정 파일 모두 PLAN.md의 `owns` 목록과 100% 일치 (`verify_owns.js` 통과: `ALL MODIFIED/CREATED FILES IN OWNS: true`).

---

## 3. 보안 감사 (npm audit --omit=dev --json) 대조

| 구분 | 시작 시점 | 종료 시점 | 판정 | 비고 |
| :--- | :---: | :---: | :---: | :--- |
| Critical | 0 | 0 | **PASS** | 0건 유지 |
| High | 0 | 0 | **PASS** | 0건 유지 |
| Moderate | 13 | 13 | **PASS** | 13건 기준선 불변 |
| Low | 0 | 0 | **PASS** | 0건 유지 |
| Info | 0 | 0 | **PASS** | 0건 유지 |
| Total | 13 | 13 | **PASS** | 신규 의존성 추가 없음, 보안 취약점 증가 0건 |

---

## 4. 할 일 1번: RED → 수정 → GREEN 실측 단언 기록

### 4.1 첫 시험: `tests/pg/w4_z_destruction.test.ts`
1. **RED 관측 (기존 취약점 재현)**:
   - 파일: `tests/pg/w4_z_destruction.test.ts`
   - 증상: 기존 execute 라우트(`src/app/api/v2/destruction-jobs/[id]/execute/route.ts`)는 DB 메타데이터만 `PURGED`/`DESTROYED`로 갱신하고 증명서를 발급하며, 실제 스토리지의 객체 삭제를 호출하지 않음.
   - 단언 실패 로그:
     ```
     FAIL tests/pg/w4_z_destruction.test.ts > 1. RED 재현: execute 후 실제 저장소 객체가 반드시 삭제되어야 함
     AssertionError: promise resolved "Uint8Array[ 67, 79, 78, ... ]" instead of rejecting
     ```
2. **외과적 수정 (Surgical Implementation)**:
   - `src/server/destruction/w4/objects.ts`: `deleteAndVerifyObject` 구현 (스토리지 DELETE 후 GET을 통한 실제 부재 검증, 403/timeout을 404로 오인하지 않는 fail-closed 설계).
   - `src/server/destruction/w4/reserve.ts`: advisory lock 직렬화, `PURGE_PENDING` 잠금으로 신규 참조/다운로드 차단.
   - `src/server/destruction/w4/worker.ts`: 스토리지 삭제 및 부재 검증 성공 시에만 `file_object -> PURGED`, `destruction_item -> DESTROYED` 전이. 삭제 실패(403/500/timeout) 시 `FAILED` 마킹.
   - `src/server/destruction/w4/finalize.ts`: 잔여 미삭제/실패 시 `job -> FAILED`, 증명서 발급 0건. 전건 성공 시에만 DC 증명서 발급.
3. **GREEN 관측**:
   - `tests/pg/w4_z_destruction.test.ts`: **4 passed (4)**
     - 1. RED->GREEN: execute 후 실제 저장소 객체 부재 검증 통과
     - 2. 403/500/timeout 실패 시: 미삭제 객체 DESTROYED 불가, 작업 FAILED, 증명서 0장
     - 3. 다건 중 2번째 객체 실패 시: 작업 FAILED, 증명서 0장
     - 4. 완료 작업 재실행 시 409 CONFLICT 반환

---

## 5. 할 일 2번: 실제 객체 삭제와 보존 구현 내역

1. **저장소 삭제 및 부재 검증 (`src/server/destruction/w4/objects.ts`)**:
   - `LocalDiskObjectStore` / `R2ObjectStore` 등 C 스토리지 어댑터를 읽기 전용으로 소비.
   - `store.delete(key)` 호출 후 즉시 `store.get(key)`로 부재를 확인.
   - ENOENT/404인 경우에만 `verifiedAbsent: true`로 인정하며, 403/500/timeout은 fail-closed로 실패 처리.
2. **경합 방지 및 잠금 예약 (`src/server/destruction/w4/reserve.ts`)**:
   - `pg_advisory_xact_lock(hashtextextended('legal_hold:' || company_id, 0))`로 법적 보류와 파기 실행을 전사 차원에서 직렬화.
   - 파기 대상 파일은 `PURGE_PENDING` 상태로 전환하여 신규 다운로드 및 연결을 원천 차단.
   - 활성 법적 보류(`ACTIVE legal_hold`) 대조 시 즉시 `BLOCKED` 처리하고 실제 저장은 보존.
3. **증명서 및 정보 비노출 (`src/server/destruction/w4/finalize.ts`)**:
   - 파기 증명서(`DC`)의 `summary`에는 `destroyed`, `blocked` 수량 및 검증 시각만 기록.
   - 원본 파일명, 객체 키, 토큰, 암호문, 개인정보 값을 일체 배제.

---

## 6. 할 일 3번: 운영·설정·감사·지원 API 및 백업 안전성

1. **설정 관리 (`src/server/operations/w4/settings.ts`, `/api/v2/operations/settings`)**:
   - `ALLOWED_SETTING_KEYS` 6종 화이트리스트 고정.
   - 비밀키/토큰/자격증명 키워드가 포함된 자유 JSON 저장 원천 차단 (`SENSITIVE_VALUE_DISALLOWED`).
2. **감사 및 접속 로그 (`src/server/operations/w4/audit.ts`, `/api/v2/operations/audit`, `/access-logs`)**:
   - Append-only 소비 전용 (수정/삭제 엔드포인트 없음).
   - 테넌트 격리(`company_id`), 허용 열만 프로젝션하여 민감 해시/IP 마스킹.
3. **컴플라이언스 리포트 (`src/server/operations/w4/compliance.ts`, `/api/v2/operations/compliance`)**:
   - 보존 정책, 활성 법적 보류, 파기 현황, 개인정보 요청 및 백업/복구 현황을 종합 집계.
   - `requireMfa: true` (AAL2 필수) 적용.
4. **개인정보 처리 요청 (`src/server/operations/w4/privacy.ts`, `/api/v2/operations/privacy-requests`)**:
   - 정보주체 이메일 원문 대신 SHA-256 단방향 해시만 DB에 보관.
   - 조회 API 응답에서 `subject_email_hash` 비노출(hiddenColumns).
5. **고객지원 헬프데스크 (`src/server/operations/w4/support.ts`, `/api/v2/operations/support`)**:
   - 티켓 접수 및 회사 격리 보장.
   - 내부 전용 댓글(`is_internal: true`)은 고객 조회 시 자동 필터링.
6. **시스템 공지 (`src/server/operations/w4/notices.ts`, `/api/v2/operations/notices`)**:
   - 유효 기간(`starts_at`, `ends_at`) 및 심각도(`INFO`, `WARN`, `CRITICAL`) 검증.
7. **백업 실행 및 복구 드릴 (`/api/v2/operations/backups`, `/restore-drills`)**:
   - 원본/운영 DB 대상 복구 시도 시 `assertEmptyDatabase` / `sameDatabase`에 의해 원천 거부.
   - 잘못된 복호화 키 및 손상된 manifest 입력 시 fail-closed 검증.

---

## 7. 테스트 및 검증 명령 실행 결과

모든 테스트 및 하네스 게이트는 포그라운드로만 실행되었으며 백그라운드 대기 없이 즉각 exit 0을 달성했습니다.

| 번호 | 실행 명령 | 대상 / 내용 | Exit Code | 결과 |
| :---: | :--- | :--- | :---: | :---: |
| 1 | `vitest run tests/pg/w4_z_destruction.test.ts` | 실제 스토리지 삭제 및 부재 검증 4종 | 0 | **4 passed** |
| 2 | `vitest run tests/pg/w4_z_hold_race.test.ts` | 법적보존-파기 직렬화 동시성 2종 | 0 | **2 passed** |
| 3 | `vitest run tests/pg/w4_z_backup.test.ts` | 백업 복구 거부·키오류·위변조·API 4종 | 0 | **4 passed** |
| 4 | `vitest run tests/pg/w4_z_http.test.ts` | AAL1/AAL2 구분, 대리접속 차단, 감사 4종 | 0 | **4 passed** |
| 5 | `vitest run tests/pg/w4_z_support.test.ts` | 지원 티켓 격리, 내부댓글 차단 3종 | 0 | **3 passed** |
| 6 | `vitest run src/server/backup` | 백업 코어 단위 테스트 4개 파일 | 0 | **25 passed** |
| 7 | `node scripts/check_i18n.js` | 다국어(i18n) 정적 키 및 래칫 검사 | 0 | **PASS** |
| 8 | `node scripts/harness/kst-guard.mjs` | 한국표준시(KST) 규격 검사 | 0 | **PASS** |
| 9 | `node scripts/harness/client-secret-guard.mjs` | 클라이언트 시크릿 유출 방지 검사 | 0 | **PASS** |
| 10 | `node scripts/harness/direct-fetch-ratchet.mjs` | 직접 fetch 호출 래칫 검사 (129개 유지) | 0 | **PASS** |
| 11 | `node scripts/harness/firebase-ratchet.mjs` | Firebase 레거시 래칫 검사 (895 <= 902) | 0 | **PASS** |
| 12 | `node scripts/harness/line-guard.mjs` | 신규/수정 파일 200줄 래칫 검사 (0개 초과) | 0 | **PASS** |
| 13 | `node scripts/harness/audit-guard.mjs` | 취약점 래칫 검사 (critical=0, high=0) | 0 | **PASS** |

---

## 8. 파일별 라인 수 검증 (Line-Guard 기준: <= 200줄)

- `src/server/destruction/w4/types.ts`: 57 lines
- `src/server/destruction/w4/schemas.ts`: 21 lines
- `src/server/destruction/w4/objects.ts`: 68 lines
- `src/server/destruction/w4/reserve.ts`: 125 lines
- `src/server/destruction/w4/worker.ts`: 80 lines
- `src/server/destruction/w4/finalize.ts`: 58 lines
- `src/server/destruction/w4/plan.ts`: 119 lines
- `src/server/operations/w4/types.ts`: 68 lines
- `src/server/operations/w4/schemas.ts`: 58 lines
- `src/server/operations/w4/settings.ts`: 85 lines
- `src/server/operations/w4/audit.ts`: 95 lines
- `src/server/operations/w4/privacy.ts`: 65 lines
- `src/server/operations/w4/support.ts`: 72 lines
- `src/server/operations/w4/notices.ts`: 50 lines
- `src/server/operations/w4/compliance.ts`: 112 lines
- `src/app/api/v2/operations/settings/route.ts`: 37 lines
- `src/app/api/v2/operations/audit/route.ts`: 37 lines
- `src/app/api/v2/operations/access-logs/route.ts`: 37 lines
- `src/app/api/v2/operations/compliance/route.ts`: 17 lines
- `src/app/api/v2/operations/privacy-requests/route.ts`: 40 lines
- `src/app/api/v2/operations/support/route.ts`: 41 lines
- `src/app/api/v2/operations/notices/route.ts`: 39 lines
- `src/app/api/v2/operations/backups/route.ts`: 39 lines
- `src/app/api/v2/operations/backups/restore-drills/route.ts`: 54 lines
- `src/app/api/v2/operations/destruction-jobs/[id]/status/route.ts`: 73 lines
- `src/app/api/v2/destruction-jobs/[id]/execute/route.ts`: 39 lines
- `src/app/api/v2/destruction-jobs/route.ts`: 25 lines

**전체 신규/수정 파일 27개 모두 200줄 이하 (최대 125줄) 원칙 완벽 준수.**

---

## 9. 오픈 항목 및 인계 사항 (Z-U/R 잔여)
1. **객체 스토리지 실환경 연동**: 현재 테스트는 격리된 로컬 디스크 및 모의 스토리지에서 DELETE 및 부재 검증을 완벽히 수행했습니다. Cloudflare R2 프로덕션 환경의 실 버킷/키 정책은 인프라 레인(C/X)과의 통합 시점에 결속됩니다.
2. **포털/프라이버시 UI 연계**: 본 계약(Z-S)에서 완성된 `/api/v2/operations/*` 엔드포인트 10종은 후속 UI 작업(Z-U)에서 컴포넌트 훅(`useV2List`, `useV2Mutation`)과 연결 가능하도록 표준 계약을 제공합니다.
3. **커밋 및 배포**: 본 작업은 지침에 따라 커밋·푸시를 수행하지 않았으며, 작업 디렉터리 상태를 온전히 보존하여 상위 에이전트(Claude)의 일괄 검수 및 병합 단계로 이관합니다.
