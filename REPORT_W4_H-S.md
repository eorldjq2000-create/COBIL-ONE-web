# W4 H-S 구현 및 전체 재검증 보고

## 1. 최초 기능 RED 증거
명령: `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_h_shifts.test.ts`
exit code: **1**. 실제 격리 PostgreSQL, 실제 인증·라우트·트랜잭션 사용. 목/skip 없음.
실패 원인: `09:00~09:00, break=0`, `22:00~06:00, break=480/481`을 기존 자원 POST가 201로 저장함.
실제 단언: `AssertionError: expected 201 to be 400 // Object.is equality`.
```text
Test Files  1 failed (1)
     Tests  3 failed | 1 passed (4)
  Start at  01:01:53
  Duration  6.57s
```

## 2. 범위와 시작 상태
이전 attempt 2 시작 상태는 clean으로 기록돼 있다. 이번 재검증 시작·종료 상태는 7절에 남긴다.
PLAN.md owns 목록 82개 파일 내에서만 수술적으로 작업. 하위 에이전트 금지, 커밋/push/배포 미실행, 포그라운드 실행 원칙 준수.

## 3. 이전 이어받기(attempt 2) 구현 기록
아래는 이전 세션의 구현 기록이다. 이번 전체 검증 결과는 5절을 기준으로 한다:
1. `src/server/hr/w4/withholdingFiling.ts`:
   - `withholdingActionsSchema`: batch, deduction-proof, generate, confirm, submit, reconcile, cancel 엄격 분리
   - `actOnWithholding`: 테넌트 스코프 검증, `payroll_result` approve 권한 검증, row_version 검증, DRAFT 상태 취소 및 원자적 롤백
   - 외부 파일/세무 연동 미합류 시 `W4_WITHHOLDING_FILING_FILES_UNAVAILABLE` 503 처리 (미지원 입력 은닉 차단)
2. `src/app/api/v2/hr/withholding-actions/route.ts`:
   - `hrRoute` + `defineRoute` 기반 POST 라우트, MFA 필수 검증
3. `src/server/import/targets/employee.ts`:
   - `ImportTarget` 인터페이스 구현 (`employee_no`, `name`, `hired_on`, `terminated_on`)
   - `validateRow`: 날짜 유효성 및 퇴사일 >= 입사일 역전 검증 (`INVALID_TERMINATION_DATE`)
   - `insert`: `createEmployee` 서비스 매핑, ONBOARDING 상태 반환
   - `cancel`: `cancelled_at`, `cancelled_by`, `cancel_reason` 기록
4. `src/server/hr/w4/employee.ts`:
   - `assertPrivateAudit` 조건부 검사 정비 (미배포 감사 함수 런타임 오류 방어)
5. `tests/pg/w4_h_payroll.test.ts`:
   - 실제 격리 PostgreSQL 및 HTTP 관통 검증
   - calculate -> CALCULATED -> review -> REVIEWED 상태 전이 및 멱등키 재요청/변조 검증
   - 결재 인스턴스 승인 요구 및 전표 연동 503 단언, 마감월 잠금(409), AAL1 거부(403)
6. `tests/pg/w4_h_recruiting.test.ts`:
   - 공개 링크 토큰 형식(43자 base64url) 검증 및 미인가 우회 차단(503)
   - 이력서 upload-intent 및 submit 스키마 엄격 검증(동의 여부 필수)
   - 채용(hire) AAL1 차단, 만료/비적격 상태 차단, 좌석 연동 의존성 검증(503)
   - 서류 다운로드 MFA 강제 및 download_log 연동 검증
7. `tests/pg/w4_h_people.test.ts`:
   - 사원 가져오기(import target) 정상 삽입/검증/취소
   - 초대 및 조직 배치 좌석 초과 차단(503)
   - 근로계약 기간 역전/중복 거부(409), 서명 파일 의존성(503), 취소 정상화
   - MBO 항목 가중치 10000 bps 합산 검증, DRAFT -> IN_REVIEW -> FINALIZED 상태 전이
   - 4대보험/원천세 파일 확정 미지원 입력 503 차단 및 DRAFT 취소 원자성 검증

## 4. C에 제출할 공유 계약/등록안
1. `src/server/import/targets/registry.ts` 등록안:
   - `import { employeeTarget } from './employee';` 추가 및 target map에 `'employee': employeeTarget` 등록
2. C 제출 SQL:
   - `GRANT EXECUTE ON FUNCTION app.redact_audit_jsonb(text, jsonb) TO authenticated, cobil_app;`
   - `INSERT INTO app.audit_redaction_registry (table_name, column_name) VALUES ('candidate', 'name_ciphertext'), ('candidate', 'email_ciphertext') ON CONFLICT DO NOTHING;`

## 5. 최종 전체 검증 (2026-11-09, Codex 재검증)
현재 상태: **부분/차단**. 선택 실행 결과로 전체 통과를 선언하지 않는다. 모든 명령은 포그라운드로 실행했다.
기본 Vitest 명령은 공용 node_modules 임시파일 쓰기 EPERM으로 시험 시작 전에 실패했다. PLAN의 native 로더로 같은 기본 설정의 전체 include를 실행했다. 파일 필터·추가 skip·설정/기준선 완화 없음.

| 명령 | exit | 실제 결과 |
| --- | --- | --- |
| `npx tsc --noEmit` | 0 | 초기·수정 후 모두 진단 출력 없음 |
| `npx vitest run` | 1 | 초기·최종 모두 vitest.config.mts 로딩 EPERM, Tests 요약 생성 전 실패 |
| `npx vitest run -c vitest.pg.config.mts` | 1 | 초기·최종 모두 vitest.pg.config.mts 로딩 EPERM, Tests 요약 생성 전 실패 |
| `node scripts/harness/client-secret-guard.mjs` | 0 | 초기·최종 실행, 원문 아래 |
| `node scripts/harness/error-leak-guard.mjs` | 0 | 초기·최종 실행, 원문 아래 |
| `node scripts/harness/line-guard.mjs` | 0 | 초기·최종 실행, 원문 아래 |
PG 실행 전후 127.0.0.1:5432 TCP 및 실제 `SELECT 1` 확인: exit 0, `127.0.0.1:5432 PostgreSQL SELECT 1 = 1`.

수정 후 단위 전체: `npx vitest run --configLoader native`, exit **0**. 요약 원문:
```text
 Test Files  1993 passed | 1 skipped (1994)
      Tests  12225 passed | 1 skipped (12226)
   Start at  17:55:01
   Duration  248.87s (transform 60.75s, setup 0ms, import 2469.80s, tests 86.90s, environment 26.30s)
```
초기 단위 전체도 1993개 파일·12225개 시험 통과, 1개 건너뜀, exit 0이었다.
건너뜀은 기존 `src/lib/finance/taxInvoice/popbillSmoke.live.test.ts:8`의 수동 외부 업체 live 시험이다. 통과로 계산하지 않는다.

수정 전 PG 전체: `npx vitest run --configLoader native -c vitest.pg.config.mts`, exit **1**. 요약 원문:
```text
 Test Files  3 failed | 212 passed (215)
      Tests  3 failed | 1103 passed | 12 skipped (1118)
   Start at  17:45:29
   Duration  460.75s (transform 3.75s, setup 0ms, import 49.97s, tests 373.23s, environment 18ms)
```
수정 후 PG 전체: `npx vitest run --configLoader native -c vitest.pg.config.mts`, exit **1**. 요약 원문:
```text
 Test Files  2 failed | 213 passed (215)
      Tests  2 failed | 1104 passed | 12 skipped (1118)
   Start at  18:00:06
   Duration  416.13s (transform 3.15s, setup 0ms, import 44.75s, tests 337.99s, environment 16ms)
```

세 가드 최종 요약 원문:
```text
[Client Secret Guard] PASS: 모든 화면 번들 환경변수 및 콘솔 로그 보안 검사 통과
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```
추가 PLAN 검사: `node scripts/check_i18n.js`, `node scripts/harness/kst-guard.mjs`, `node scripts/harness/direct-fetch-ratchet.mjs`, `node scripts/harness/firebase-ratchet.mjs`, `node scripts/harness/audit-guard.mjs` 각각 exit **0**.
Firebase 전체 895개(기준선 902), 직접 fetch 129개(기준선 129). 이번 수정은 Firebase 제거 작업이 아니다.

저장소 필수 `npm run harness`: exit **1**. 실제 gates 배열은 21개다. 요약 원문:
```text
15/21 통과 (6 실패) — FAIL (총 소요시간: 116.9s)
```
FAIL: lint, pg, ui, coverage, build, api-smoke. 나머지 15개 PASS(일반/strict typecheck 및 secret 포함). coverage/UI는 설정 로딩 전 실패, api-smoke는 build 실패로 미실행이다.
`npm run lint` 별도 실행도 exit **1**: `✖ 25 problems (0 errors, 25 warnings)` / `ESLint found too many warnings (maximum: 0).`
시작·종료 별도 `npm audit --omit=dev --json`: 각각 exit **1**, 양쪽 수량 원문 동일:
```json
{"info":0,"low":0,"moderate":20,"high":0,"critical":0,"total":20}
```
작업 중 증가는 0이지만 PLAN의 moderate 13 기준 초과다. audit-guard는 full moderate=39를 출력하고 exit 0이어도 moderate 통과 증거가 아니다.

## 6. 수정과 owns 밖 실패 인계
이번 코드 변경은 `src/app/api/v2/engines/payroll/[id]/route.ts:23` 한 곳이다. ID 검증 실패도 공통 응답 후처리를 거쳐 `cache-control: private, no-store`가 붙는다.
재현: `params.id=' '` 또는 `not-a-uuid`의 400 응답에 헤더가 없었다. 기존 `tests/pg/pgr5_payroll_inputs.test.ts:101`에서 `expected null to be 'private, no-store'`로 실패했다.
단언은 그대로 보존했다. 수정 후 `npx vitest run --configLoader native -c vitest.pg.config.mts tests/pg/pgr5_payroll_inputs.test.ts`, exit **0**:
```text
 Test Files  1 passed (1)
      Tests  18 passed (18)
```
호출부 전수 `rg -n`: `tests/pg/pgr5_payroll_inputs.test.ts:3`, `pgr5_payroll_security.test.ts:4`, `pgr5_payroll_flow.test.ts:4`가 같은 GET을 import한다. `readPayroll` 호출은 해당 route 1곳이다.

| owns 밖 파일:줄 | 재현·원인·인계 방향 |
| --- | --- |
| `src/server/backup/pgCommand.ts:16`, `:17`, `:25` / `src/server/backup/backupService.ts:75` | 전체 PG에서 백업 실패. `pg_dump --version`: ENOENT, `wsl.exe --exec pg_dump --version`: Wsl/Service/CreateInstance/E_ACCESSDENIED. 사용 가능한 PG CLI/WSL 실행 권한을 환경 소유자가 준비해야 한다. WSL 종료·Docker 재시작은 하지 않았다. |
| `tests/pg/backup_restore.test.ts:117`, `:154`; `tests/pg/backup_restore_safety.test.ts:48` | 실제 backup 호출 2건 및 beforeAll 실패. safety의 12개 시험은 실행되지 않았으므로 통과가 아니다. 단언·목·timeout을 바꾸지 않았다. |
| `node_modules/vite/dist/node/chunks/node.js:38258` | 기본 단위/PG, harness PG/UI/coverage에서 .vite-temp 설정 파일 open EPERM. node_modules는 A:/lanes/pgr6-ui0/node_modules를 향한 junction이다. 설정/공유 의존성을 수정하지 않고 native 전체 실행을 별도로 기록했다. |
| `package.json:12` / `node_modules/next/package.json:1` | harness build의 `next build`: Could not find the Next.js package (next/package.json). 공용 junction 대상은 Turbopack workspace root 밖이다. 소유자가 의존성 배치를 정리해야 하며 api-smoke도 재실행해야 한다. |
| `scripts/harness/auditPolicy.mjs:123`, `:208` | critical/high만 판정해 audit guard가 PASS다. 운영 moderate 20 > 계약 13의 초과를 별도 인계한다. 의존성·기준선·예외는 변경하지 않았다. |
| `src/app/api/apply/route.success.test.ts:69` | `npm run lint`: companyCode 명명 경고 1건. |
| `src/hooks/useEquipments.ts:43`, `:53` | 같은 lint: companyCode 경고 2건. |
| `src/lib/demo/demoCompanyPurge.ts:29`, `:31`, `:45`, `:64`, `:77`, `:83` | 같은 lint: companyCode 경고 6건. |
| `tests/e2e/spike/auth_helper.ts:80`, `:93` | 같은 lint: userId 경고 2건. |
| `tests/pg/aal2_sensitive.test.ts:61`, `:64` | 같은 lint: userId 경고 2건. |
| `tests/pg/branch_scope_pen.test.ts:163`, `:166` | 같은 lint: userId 경고 2건. |
| `tests/pg/me_profile.test.ts:77`, `:78` | 같은 lint: userId 경고 2건. |
| `tests/rules/impersonation.rules.test.ts:42`, `:45`, `:46`, `:50`, `:52`, `:56`, `:58`, `:65` | 같은 lint: companyCode 경고 8건. 25개 모두 owns 밖이므로 보존했다. |

## 7. 이번 세션 범위와 git 상태
이번 변경 파일: 위 급여 GET route와 이 REPORT 2개. 시작부터 있던 employee.ts·미추적 구현/시험·기타 산출물은 보존했다. 시험 파일·단언 변경 0, 커밋/push/배포 없음.
하네스 prebuild가 manifest를 LF로 다시 썼으나 내용이 HEAD와 동일함을 확인해 시작 checkout 줄바꿈으로 복원했다. manifest의 최종 diff는 없다.
시작 `git status --short` 원문:
```text
 M REPORT_W4_H-S.md
 M src/server/hr/w4/employee.ts
?? .handoff-snapshot.json
?? _prod_batches/AGY-pgr18-hsc-2/
?? codexq_r1.log
?? src/app/api/v2/hr/withholding-actions/
?? src/server/hr/w4/withholdingFiling.ts
?? src/server/import/targets/employee.ts
?? tests/pg/w4_h_payroll.test.ts
?? tests/pg/w4_h_people.test.ts
?? tests/pg/w4_h_recruiting.test.ts
```
종료 `git status --short` 원문:
```text
 M REPORT_W4_H-S.md
 M src/app/api/v2/engines/payroll/[id]/route.ts
 M src/server/hr/w4/employee.ts
?? .handoff-snapshot.json
?? _prod_batches/AGY-pgr18-hsc-2/
?? codexq_r1.log
?? src/app/api/v2/hr/withholding-actions/
?? src/server/hr/w4/withholdingFiling.ts
?? src/server/import/targets/employee.ts
?? tests/pg/w4_h_payroll.test.ts
?? tests/pg/w4_h_people.test.ts
?? tests/pg/w4_h_recruiting.test.ts
```
시작 `git diff --name-only`: `REPORT_W4_H-S.md`, `src/server/hr/w4/employee.ts`.
종료 `git diff --name-only`: `REPORT_W4_H-S.md`, `src/app/api/v2/engines/payroll/[id]/route.ts`, `src/server/hr/w4/employee.ts`.
최종 확인: 변경 2개 파일 모두 owns 안, UTF-8 BOM 없음, 199줄 이하. `git diff --check` exit 0, HEAD 변경 없음. 단위/초기·최종 PG/세 가드 요약은 실제 로그와 줄 단위로 일치했다. 비밀값은 출력/REPORT에 기록하지 않았다.
