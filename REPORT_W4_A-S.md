# REPORT: W4 A-S 결재 서버 전체 재검증

## 1. 범위와 현재 결론
- **전체 통과 아님.** 기본 Vitest 시작 오류, PG 전체 실패·건너뜀, 하네스 실패가 두 차례 재현됐다. 최종 PG도 12개 파일·24개 시험 실패, 시험 12개 건너뜀이다.
- 이번 세션의 최종 내용 변경은 `REPORT_W4_A-S.md`만이다. owns 안에서 새로 수정해야 할 코드 결함은 확인되지 않았다.
- 시작부터 있던 `schema.ts`, `documentAccess.ts`, `w4_a_scope.test.ts` 변경을 보존했다. 이번 세션에서 시험 단언·설정·래칫·권한 차단을 변경하지 않았다.
- 모든 시험은 포그라운드 프로세스로 실행했다. 커밋·push·배포·WSL 종료·Docker 재시작은 하지 않았다.

## 2. 기존 변경과 미합류 상태
- `src/server/engines/approval/schema.ts:7`: 잘못된 금액 문자열의 BigInt 변환 예외를 false로 처리하는 기존 수정 유지.
- `src/server/engines/approval/documentAccess.ts:80`: 타 지점 원문 탐색 후 RLS 설정을 복구하는 기존 변경 유지.
- `tests/pg/w4_a_scope.test.ts:116`: 범용 변경 차단의 405 `READ_ONLY_RESOURCE` 기대값 변경은 시작부터 존재했다.
- `completion.ts:19`와 `submit.ts:37`의 `APPROVAL_INTEGRATION_REQUIRED`(503) 차단 유지. P/I 완료 함수·C 원문 동결 합류 전 실제 업무 확정 성공은 입증되지 않았다.
- 이전 보고서의 결재 단위 43개·W4 PG 50개 부분 통과 기록은 이번 전체 검증 결과로 사용하지 않는다.
- partners-recruiting 외부 소비자, UI 4개 연결·옛 route 8개 삭제, security-audit run-1~3 및 두 검증기 증거는 이번 범위에서 미확인이다.

## 3. 첫 전체 실행 결과
| 명령 | exit | 실제 결과 |
| --- | --- | --- |
| `npx.cmd tsc --noEmit` | 0 | 출력 없음 |
| `npx.cmd vitest run` | 1 | `.vite-temp` EPERM, 시험 시작 전 오류, Test Files/Tests 집계 없음 |
| `npx.cmd vitest run --configLoader native` | 0 | 아래 원문; 수동 외부 연동 1개 건너뜀 |
| `npx.cmd vitest run -c vitest.pg.config.mts` | 1 | `.vite-temp` EPERM, 시험 시작 전 오류, Test Files/Tests 집계 없음 |
| `npx.cmd vitest run -c vitest.pg.config.mts --configLoader native` | 1 | 아래 원문; 실패 suite 1개 때문에 시험 12개 건너뜀 |
| `node scripts/harness/client-secret-guard.mjs` / `error-leak-guard.mjs` / `line-guard.mjs` | 각각 0 | client-secret PASS / error-leak 94(기준선 94) / 200줄 초과 0 |
| `npm.cmd run harness` | 1 | 15/21 통과 (6 실패) — FAIL (총 소요시간: 83.1s) |
```text
 Test Files  1992 passed | 1 skipped (1993)
      Tests  12250 passed | 1 skipped (12251)
   Duration  242.05s (transform 59.58s, setup 0ms, import 2395.98s, tests 90.48s, environment 27.41s)
 Test Files  12 failed | 204 passed (216)
      Tests  24 failed | 1100 passed | 12 skipped (1136)
   Duration  604.10s (transform 4.01s, setup 0ms, import 61.23s, tests 487.73s, environment 20ms)
```

## 4. 소유 범위 밖 실패·계약 충돌과 재현
PG 각 행의 재현: `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts <아래 시험 파일>`.
기존 가상 원문·범용 결재 CRUD 성공 기대는 PLAN의 실제 원문 검증·readOnly 요구와 충돌한다. 실제 원문 fixture와 동등 이상 행동 단언으로 전환할 기존 시험 담당자/C 인계 사항이며, 미등록 원문 허용이나 보안 열 노출로 통과시키지 않았다.
| 위치 | 실제 재현 / 필요한 조치 |
| --- | --- |
| `tests/pg/pgr7_approval_all.test.ts:31` | 임의 `ALL_TWO_MEMBERS` 상신이 200 기대→503. 실제 원문 fixture 전환 필요 |
| `tests/pg/pgr7_approval_parity.test.ts:102` | `PARITY_*` 상신 3건이 200 기대→503. 실제 원문·활성 역할 기반 parity 재구성 필요 |
| `tests/pg/pgr7_approval_submit.test.ts:39`, `:60` | `REQUIRED_AMOUNT` 200 기대→503, 타사/없는 MEMBER 400 기대→503. 원문 검증을 먼저 만족하는 fixture 필요 |
| `tests/pg/pgr7_approval_generic.test.ts:28` | `GENERIC_DOC`+임의 UUID 상신 200 기대→503. 기존 PATCH/transition 불변 단언까지 도달하지 못함 |
| `tests/pg/pgr7_approval_withdraw.test.ts:27`, `:62` | `WD_DOC` 상신 200 기대→503. 회수·멱등 행동 전 실제 원문 준비 필요 |
| `tests/pg/pgr7_approval_flow.test.ts:38`, `:79`, `:122`, `:168` | ANY/위임 상신 200 기대→503, QUORUM 후 act 200 기대→400, 병렬 inbox rows 없음. 가상 원문 실패의 후속 오류 포함 |
| `tests/pg/pgr7_approval_edge.test.ts:40`, `:84` | 상신 실패 후 undefined instance로 act: 403 기대→400, 동시 응답 `[400,400]`에 200 없음 |
| `tests/pg/pgr3_7_approval_flow.test.ts:39`, `:47`, `:93` | 범용 approval-instances 쓰기 400/201/403 기대→405. 계약상 readOnly 유지, 기존 흐름 시험 전환 필요 |
| `tests/pg/pgr3_7_registry.test.ts:160` | readOnly 7개 기대, 정의/정의단계/인스턴스/위임 추가로 실제 11개. 기존 등록 명세 시험 인계 |
| `tests/pg/sensitive_columns_registry.test.ts:107` | `approval_definition_step.approver_rule` DB 등록 누락으로 false. `db/migrations/0033_audit_redaction_registry.sql:27` 이후 공용 등록 보강 필요 |
| `src/server/backup/backupService.ts:75`; `tests/pg/backup_restore.test.ts:117`, `:154`; `tests/pg/backup_restore_safety.test.ts:48` | `Backup failed; no successful backup was published`. safety beforeAll 실패로 12개 skipped |

백업 환경 재현: 네이티브 `pg_dump` 없음. `wsl.exe --exec pg_dump --version`은 exit -1, `Wsl/Service/CreateInstance/E_ACCESSDENIED`. `src/server/backup/pgCommand.ts:16`의 WSL 대체 실행이 이 환경에서 불가능하다. 우회·재시작하지 않았다.

lint 재현은 `npm.cmd run lint`(하네스 내 실제 실행). 원문 `✖ 25 problems (0 errors, 25 warnings)` / `ESLint found too many warnings (maximum: 0).` 아래 전부 owns 밖이다.
| 파일 | 경고 줄 |
| --- | --- |
| `src/app/api/apply/route.success.test.ts` | 69 |
| `src/hooks/useEquipments.ts` | 43, 53 |
| `src/lib/demo/demoCompanyPurge.ts` | 29, 31, 45, 64, 77, 83 |
| `tests/e2e/spike/auth_helper.ts` | 80, 93 |
| `tests/pg/aal2_sensitive.test.ts` | 61, 64 |
| `tests/pg/branch_scope_pen.test.ts` | 163, 166 |
| `tests/pg/me_profile.test.ts` | 77, 78 |
| `tests/rules/impersonation.rules.test.ts` | 42, 45, 46, 50, 52, 56, 58, 65 |

- 기본 Vitest/하네스 PG·UI·coverage: `node_modules/vite/dist/node/chunks/node.js:38258`의 설정 번들 임시 파일 쓰기가 EPERM. `node_modules`는 `A:/lanes/pgr6-ui0/node_modules`를 향한 Junction이다. 설정 파일 수정 없이 native 로더로 동일 전체 include 범위를 실행했다.
- 하네스 build(`scripts/harness.mjs:40`): `Error: Could not find the Next.js package (next/package.json)`, 탐색 루트 `A:/lanes/pgr17-asd`. Junction이 루트 밖을 가리키는 환경이며 의존성/Next 설정은 owns 밖이다. api-smoke(`:41`)는 `build 실패로 실행 불가`.
- 단위 skipped 1개: `src/lib/finance/taxInvoice/popbillSmoke.live.test.ts:6`~`:8`의 `POPBILL_SMOKE=YES` 수동 외부 연동 조건. 실제 비밀값이나 외부 호출로 강제 실행하지 않았다.

## 5. C 및 다른 레인 인계 (SQL은 제출안이며 미적용)
원문·스냅샷·양식/정의 버전 제약/RLS, 범용 우회 차단, P/I 동일 client 완료 함수는 각 소유자 합류가 필요하다. F/H 미합류 문서는 차단 상태다.
이전 보고서 SQL 제안은 아래와 같으며 이번 작업에서 적용·정당성 검증하지 않았다. 마이그레이션 번호와 공유 registry는 소유하지 않는다.
```sql
CREATE UNIQUE INDEX IF NOT EXISTS uq_approval_instance_active_source
  ON app.approval_instance (company_id, document_type, document_id)
  WHERE status IN ('IN_PROGRESS', 'APPROVED');
ALTER TABLE app.approval_definition ADD COLUMN IF NOT EXISTS form_snapshot jsonb
  NOT NULL DEFAULT '{"fields":[],"signature_required":false}'::jsonb;
```
추가 인계: `hr_approval_appr.ts:34`, `:118`, `:148`의 숨김 열과 DB 등록을 일치시킬 C 마이그레이션 필요. `0033_audit_redaction_registry.sql:18`의 등록 함수에 다음 세 쌍을 반영해야 한다.
```sql
SELECT app.register_audit_redaction_column('approval_definition_step', 'approver_rule');
SELECT app.register_audit_redaction_column('approval_action', 'comment');
SELECT app.register_audit_redaction_column('approval_delegation', 'resource_filter');
```
A-U endpoint/DTO 인계: 기존 submit/inbox/act와 forms, forms/[id], definitions. strict 입력은 회사/기안자/역할을 받지 않으며 원문 UUID·버전·금액을 서버 검증한다. 최종 확정은 현재 503 복구 안내가 필요하다. UI·locale 수정 없음.

기존 A-U 번역 인계안(구현 여부와 별도):
| Key | KO | EN | JA | ZH |
| --- | --- | --- | --- | --- |
| `approval.status.draft` | 임시저장 | Draft | 下書き | 草稿 |
| `approval.status.in_progress` | 결재진행중 | In Progress | 決裁進行中 | 审批中 |
| `approval.status.approved` | 결재완료 | Approved | 決裁完了 | 已审批 |
| `approval.status.rejected` | 반려 | Rejected | 却下 | 已驳回 |
| `approval.status.withdrawn` | 회수 | Withdrawn | 取下 | 撤回 |
| `approval.action.approve` | 승인 | Approve | 承認 | 同意 |
| `approval.action.reject` | 반려 | Reject | 却下 | 驳回 |
| `approval.action.withdraw` | 결재회수 | Withdraw | 取下 | 撤回 |
| `approval.error.source_branch_mismatch` | 원문 지점을 확인해 주세요 | Check the original branch | 元の支点を確認してください | 请确认原始分支机构 |
| `approval.error.source_amount_mismatch` | 원문 금액을 새로 조회해 주세요 | Refresh the document amount | 元の金額を再照会してください | 请重新查询原始金额 |

## 6. 최종 검증 (재실행 원문)
실행 일자 2026-11-09 KST. 두 차례 모두 PostgreSQL 127.0.0.1:5432 확인 후 PG를 실행했다. TCP·SSLRequest 응답 S와 실제 SELECT를 확인했다.
```text
Postgres 127.0.0.1:5432 TCP + PostgreSQL SSLRequest: PASS (S)
Postgres SELECT: PASS; server_version_num=180006
```
| 실제 명령 | 최종 exit | 비고 |
| --- | --- | --- |
| `npx.cmd tsc --noEmit` | 0 | 16:10:28~16:10:39, stdout 없음 |
| `npx.cmd vitest run` | 1 | 16:10:59, 시작 오류; Test Files/Tests 없음 |
| `npx.cmd vitest run --configLoader native` | 0 | 전체 1,993개 파일 대상, 16:11:05 시작; 아래 원문 |
| `npx.cmd vitest run -c vitest.pg.config.mts` | 1 | 16:15:21, 시작 오류; Test Files/Tests 없음 |
| `npx.cmd vitest run -c vitest.pg.config.mts --configLoader native` | 1 | 전체 216개 파일 대상, 16:15:25~16:24:17; 아래 원문 |
| `node scripts/harness/client-secret-guard.mjs` | 0 | 16:13:18 재실행 |
| `node scripts/harness/error-leak-guard.mjs` | 0 | 16:13:42 재실행 |
| `node scripts/harness/line-guard.mjs` | 0 | 16:14:04 재실행 |
| `npm.cmd run harness` | 1 | 16:16:23~16:17:02; 실제 gates 배열은 21개 |
| `npm.cmd audit --omit=dev --json` | 1 → 1 | 시작/종료 moderate 20→20, high 0→0, critical 0→0. 증가 없음; PLAN의 moderate 13 기준은 초과한 기존 상태 |

기본 단위/PG 명령의 시작 실패 원문(임시 파일명은 실행별 상이, 전체 값은 보안 정제한 임시 로그에 보존):
```text
failed to load config from A:\lanes\pgr17-asd\vitest.config.mts
failed to load config from A:\lanes\pgr17-asd\vitest.pg.config.mts
```
오류 종류는 두 명령 모두 `Error: EPERM: operation not permitted, open`이며 `.vite-temp` 아래 설정 임시 파일 쓰기다. native 결과로 이 실패를 통과 처리하지 않는다.
단위 전체 재실행 원문:
```text
 Test Files  1992 passed | 1 skipped (1993)
      Tests  12250 passed | 1 skipped (12251)
   Start at  16:11:05
   Duration  250.42s (transform 62.80s, setup 0ms, import 2484.83s, tests 94.29s, environment 28.00s)
```
PG 전체 재실행 원문:
```text
 Test Files  12 failed | 204 passed (216)
      Tests  24 failed | 1100 passed | 12 skipped (1136)
   Start at  16:15:26
   Duration  530.29s (transform 3.62s, setup 0ms, import 48.83s, tests 444.31s, environment 17ms)
```
가드 및 전체 하네스 재실행 원문:
```text
[Client Secret Guard] PASS: 모든 화면 번들 환경변수 및 콘솔 로그 보안 검사 통과
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
15/21 통과 (6 실패) — FAIL (총 소요시간: 38.0s)
```
하네스 실패: lint, pg, ui, coverage, build, api-smoke. 별도 PG 전체 재실행도 함께 보고하며 필수 건너뜀을 성공으로 세지 않는다.
명령별 전체 출력·종료코드·시각의 보안 정제 로그: `C:/Users/cs376/AppData/Local/Temp/pgr17-asd-8c3300cff0f04519aabf1ab3086532b9/`의 `initial-*`, `final-*` `.log`/`.json`.

## 7. 소유권 및 작업 트리 대조
이번 최종 변경: `REPORT_W4_A-S.md`(owns). 초기 3개 변경은 그대로다. 소유 파일 30개 전부 BOM 0·199줄 이하이며 보고서는 `wc -l` 기준 181줄이다.
하네스 prebuild의 `slotManifest.generated.ts` 줄끝 재작성을 발견해 원래 CRLF·282바이트로 복구했다(인덱스 크기 일치·내용 diff 0 확인). 이 파일의 최종 변경은 없다.
시작 `git status --short` 원문(도구/배치가 남긴 기존 미추적 파일 포함):
```text
 M src/server/engines/approval/documentAccess.ts
 M src/server/engines/approval/schema.ts
 M tests/pg/w4_a_scope.test.ts
?? .handoff-snapshot.json
?? REPORT_W4_A-S.md
?? _prod_batches/AGY-pgr17-asd-2/
?? _prod_batches/AGY-pgr17-asd-q1/
?? agyq_1.log
?? codexq_1.log
?? codexq_r26.log
?? pg.out
?? run2.log
?? tsc.out
?? unit.out
```
시작 `git diff --name-only` 원문:
```text
src/server/engines/approval/documentAccess.ts
src/server/engines/approval/schema.ts
tests/pg/w4_a_scope.test.ts
```
종료 `git status --short`와 `git diff --name-only`도 위 시작 원문과 동일하다. 기존 미추적 배치/로그는 손대지 않았다.
`git diff --check` exit 0. 이번 작업의 최종 변경은 보고서뿐이며 커밋은 하지 않았다.
