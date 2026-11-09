# W4 F-S 검증 보고

전체 통과 상태가 아니다. 요청한 전체 재실행을 끝냈으며, 아래 실패를 수정 범위 밖 또는 계약 충돌로 인계한다.
이번 작업에서 제품 코드·시험·단언·기준선은 변경하지 않았다. 수정 파일은 owns의 `REPORT_W4_F-S.md` 하나다.
커밋·push·배포, WSL 종료, Docker 재시작은 실행하지 않았다. 비밀값은 보고하지 않는다.

## 이전 최초 실행 — 기능 RED 원문 보존
이 절은 이전 레인에서 남긴 기록이며 이번 실행 결과와 구분한다.
명령: `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_f_journal.test.ts`, exit 1.
```text
 RUN  v4.1.12 A:/lanes/pgr18-fs
 ❯ tests/pg/w4_f_journal.test.ts (11 tests | 11 failed) 1728ms
AssertionError: expected undefined to be type of 'function'
Expected: "function"
Received: "undefined"
 Test Files  1 failed (1)
      Tests  11 failed (11)
   Start at  01:02:30
   Duration  3.27s (transform 790ms, setup 0ms, import 1.28s, tests 1.73s, environment 0ms)
```
기존 보고서의 금융 단위 15파일/135시험 및 W4 PG 5파일/31시험 기록은 부분 실행이므로 전체 통과 근거로 사용하지 않는다.

## 이번 작업 시작 상태
HEAD: `e3c77f0f`. `git status --short` 원문:
```text
 M REPORT_W4_F-S.md
 M src/server/finance/w4/expenseBudget.ts
 M src/server/finance/w4/schema.ts
 M src/server/finance/w4/taxInvoice.ts
 M src/server/finance/w4/write.ts
?? .handoff-snapshot.json
?? _prod_batches/AGY-pgr18-fsc-2/
?? codexq_1.log
?? pg.out
?? run2.log
?? src/app/api/v2/finance/assets/
?? src/app/api/v2/finance/journal-tools/
?? src/app/api/v2/finance/statements/
?? src/app/api/v2/finance/treasury/
?? src/server/finance/w4/assets.ts
?? src/server/finance/w4/journal.test.ts
?? src/server/finance/w4/journalTools.ts
?? src/server/finance/w4/statements.ts
?? src/server/finance/w4/treasury.ts
?? src/server/import/targets/journal-entry.ts
?? tests/pg/w4_f_bank_budget.test.ts
?? tests/pg/w4_f_tax_assets.test.ts
?? tsc.out
?? unit.out
```
시작 `git diff --name-only`: 위 M 표시 5개 파일이다. 기존 변경·미추적 파일을 보존한다.
`slotManifest.generated.ts`는 시작 시 diff가 없었다. 하네스 prebuild의 줄바꿈 변경은 원본과 내용 동일성을 확인한 뒤 시작 바이트로 복원했다. 종료 시 상태·diff 모두 없다.

## 기존 구현과 C/X 인계
- 전표 헤더+행 작성/수정/확정/역분개, 기간 관리와 범용 쓰기 차단 구현이 들어 있다.
- 은행·경비·예산·세무·자산·자금·재무제표·전표 도구 및 import target 구현이 들어 있다. 전체 수용 통과는 아니다.
- `src/server/import/targets/registry.ts`에 `journalEntryTarget` import 및 `journal_entry: journalEntryTarget` 등록이 필요하다(owns 밖, 미수정).
- CODEF·세금계산서 제공업체·OCR 공용 송신/외부 실행기는 C/X 합류 전 차단 상태다. 외부 성공을 검증했다고 보고하지 않는다.
- 서버 연결 최종 승인용 security-audit run-1~3 및 두 검증기는 이번 검증 범위에서 실행하지 않았다.

## 실패 위치·재현 및 미수정 이유
아래 재현은 모두 전체 실행에서 관측했다. 특정 파일 실행으로 전체 통과를 주장하지 않는다.

| 분류 | 파일:줄 | 입력·실제 결과 및 인계 |
|---|---|---|
| 실행 환경 | `node_modules/vite/dist/node/chunks/node.js:38258` | 기본 로더가 공유 `node_modules/.vite-temp`에 쓰다가 EPERM. 원래 단위/PG 명령 exit 1. PLAN의 native 로더로 같은 include 전체를 별도 실행했다. node_modules·설정은 owns 밖이다. |
| 백업 도구 | `src/server/backup/pgCommand.ts:16`, `src/server/backup/backupService.ts:75` | pg_dump/pg_restore가 PATH에 없고 override도 없다. `wsl.exe --exec pg_dump --version` exit 4294967295, `Wsl/Service/CreateInstance/E_ACCESSDENIED`. 백업 실패는 owns 밖이며 환경 차단이다. |
| 백업 시험 | `tests/pg/backup_restore.test.ts:117`, `:154`; `tests/pg/backup_restore_safety.test.ts:48` | 백업 오류 2건과 beforeAll 실패 1건. 후자의 12시험은 건너뜀으로 집계되어 성공으로 계산하지 않는다. |
| 전표·세무 계약 충돌 | `tests/pg/pgr3_5_flow.test.ts:65`, `:94`; `tests/pg/fixtures/pgr3_5_flow.ts:33` | 범용 journal-entries/tax-invoices에 company_id를 주입하면 400 기대, 실제 405. 기존 시험은 범용 생성/확정/발행도 기대하지만 W4 전용 경계와 충돌한다. |
| 전표 상태 지도 | `tests/pg/pgr3_5_registry.test.ts:90` | 범용 DRAFT→POSTED 기대, 실제 간선 []. `src/server/resources/domains/quality_finance_journals.ts:29`의 차단은 owns 안의 계약 요구다. 외부 시험/지도 합류가 필요하며 간선을 다시 열지 않았다. |
| 경비 계약 충돌 | `tests/pg/pgr3_6_flow.test.ts:80` | 범용 expense-claims 헤더 생성에 201 기대, 실제 405. `src/server/resources/domains/bank_budget_payroll_expense.ts:14`의 readOnly를 해제하면 전용 거래 경계를 우회하므로 유지했다. |
| 경비 오류 코드 | `tests/pg/pgr3_6_security.test.ts:27`, `:43`, `:52` | 서버 열 주입/타사 PATCH/읽기 전용 생성에 400/404/403 기대, 실제 모두 405. 공용 route의 readOnly 선검사(`src/app/api/v2/r/[resource]/route.ts:122`, `src/app/api/v2/r/[resource]/[id]/route.ts:75`)는 owns 밖이다. |
| 자산 상태 지도 | `tests/pg/pgr3_6_registry.test.ts:86` | ACTIVE→DISPOSED 간선 기대, 실제 DRAFT→ACTIVE만 존재. `src/server/resources/domains/bank_budget_payroll_bank.ts:78`의 범용 처분 차단은 전용 처분 전표 경계를 보존한다. 외부 지도/시험 합류 필요. |
| 의존성 | `package.json:45`, `:60`, `:62`; `package-lock.json:18532` | npm audit --omit=dev가 moderate 20, high 0, critical 0. 계약 기준 moderate 13보다 7 많다. 의존성·lockfile은 owns 밖이라 미수정. audit-guard PASS만으로 기준 충족이라 보고하지 않는다. |
| 빌드 환경 | `next.config.ts:5`; `scripts/harness.mjs:218` | node_modules가 레인 밖 `A:/lanes/pgr6-ui0/node_modules`를 가리키는 junction. Turbopack이 작업 루트에서 next/package.json을 찾지 못해 실패하고 api-smoke도 실행 불가. 설정·의존성 경계는 owns 밖이다. |

범용 쓰기/간선 관련 실패는 owns 안의 보호 변경과 외부 기존 시험 계약의 충돌이다. 단순히 “시험 파일이 밖”이라는 이유로 무관한 실패로 분류하지 않는다.
계약의 보호를 유지하면서 해결하려면 공용 route/지도/기존 시험의 합류 검토가 필요하다. 시험 단언 삭제·완화나 범용 우회 복원은 하지 않았다.
lint는 `eslint . --max-warnings=0`에서 companyCode/userId 명명 관련 no-restricted-syntax 경고 25개(0 errors)로 실패했다. 아래 전부 owns 밖이며 재현 명령은 `npm.cmd run lint`다.

| 파일 | 경고 줄 |
|---|---|
| `src/app/api/apply/route.success.test.ts` | 69 |
| `src/hooks/useEquipments.ts` | 43, 53 |
| `src/lib/demo/demoCompanyPurge.ts` | 29, 31, 45, 64, 77, 83 |
| `tests/e2e/spike/auth_helper.ts` | 80, 93 |
| `tests/pg/aal2_sensitive.test.ts` | 61, 64 |
| `tests/pg/branch_scope_pen.test.ts` | 163, 166 |
| `tests/pg/me_profile.test.ts` | 77, 78 |
| `tests/rules/impersonation.rules.test.ts` | 42, 45, 46, 50, 52, 56, 58, 65 |

## 최종 검증 — 2026-11-09 KST, 전체 재실행
포그라운드 실행. 파일 필터를 사용하지 않았다. 기본 로더 실패와 native 로더 전체 결과를 구분한다.
아래 최종 원문은 각 명령이 종료된 뒤 확인했다. 건너뜀·환경 차단을 성공으로 계산하지 않는다.

### 타입 검사
`npx.cmd tsc --noEmit`: 최종 재실행 exit 0, stdout/stderr 출력 없음.

### 단위 전체
`npx.cmd vitest run`: 최초 및 최종 재실행 모두 exit 1, 설정 로딩 EPERM으로 시험 시작 전 실패.
`npx.cmd vitest run --configLoader native`: 최종 재실행 exit 0.
최종 전체 실행 원문:
```text
 Test Files  1993 passed | 1 skipped (1994)
      Tests  12221 passed | 1 skipped (12222)
   Start at  12:07:34
   Duration  368.31s (transform 76.72s, setup 0ms, import 3757.59s, tests 113.06s, environment 41.73s)
```
최초 전체 실행(exit 0) 원문:
```text
 Test Files  1993 passed | 1 skipped (1994)
      Tests  12221 passed | 1 skipped (12222)
   Start at  11:48:23
   Duration  364.67s (transform 73.89s, setup 0ms, import 3720.05s, tests 111.27s, environment 42.32s)
```
건너뜀은 `src/lib/finance/taxInvoice/popbillSmoke.live.test.ts:8`의 POPBILL_SMOKE 조건부 외부 실연동 시험 1건이다.

### PostgreSQL 전체
접속 확인 원문: 최초 `Postgres 127.0.0.1:5432 SSLRequest: PASS`, 최종 `Postgres 127.0.0.1:5432 SELECT 1: PASS`.
`npx.cmd vitest run -c vitest.pg.config.mts`: 최초 및 최종 재실행 모두 exit 1, 설정 로딩 EPERM.
`npx.cmd vitest run --configLoader native -c vitest.pg.config.mts`: 최종 재실행 exit 1.
최종 전체 실행 원문:
```text
 Test Files  7 failed | 208 passed (215)
      Tests  10 failed | 1095 passed | 12 skipped (1117)
   Start at  12:14:04
   Duration  489.12s (transform 4.40s, setup 0ms, import 53.95s, tests 394.18s, environment 20ms)
```
최초 전체 실행(exit 1) 원문:
```text
 Test Files  7 failed | 208 passed (215)
      Tests  10 failed | 1095 passed | 12 skipped (1117)
   Start at  11:55:48
   Duration  502.17s (transform 4.45s, setup 0ms, import 55.47s, tests 404.70s, environment 20ms)
```

### 보안·줄 수 게이트
아래 세 명령은 최초 및 최종 재실행 모두 exit 0. 아래는 최종 출력 원문이다.
```text
node scripts/harness/client-secret-guard.mjs
[Client Secret Guard] PASS: 모든 화면 번들 환경변수 및 콘솔 로그 보안 검사 통과
node scripts/harness/error-leak-guard.mjs
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
node scripts/harness/line-guard.mjs
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

### 전체 하네스와 의존성
`npm.cmd run harness`: exit 1. 문서의 19개 안내와 달리 실제 gates 배열은 21개다. 전체를 실행했다.
```text
15/21 통과 (6 실패) — FAIL (총 소요시간: 83.5s)
```
실패: lint, pg, ui, coverage, build, api-smoke. pg/ui/coverage는 설정 로딩 실패로 시험/커버리지 미검증이다.
PASS: i18n, line-guard, audit, secret, portal-auth-points, kst-guard, error-leak, view-inline, modal-portal, route-params-guard, firebase-ratchet, direct-fetch-ratchet, client-secret, typecheck, typecheck:strict.
`npm.cmd audit --omit=dev --json`: 시작·종료 모두 exit 1, info 0/low 0/moderate 20/high 0/critical 0/total 20. 시작 대비 증가는 없지만 계약 기준 moderate 13은 초과한다.

## 종료 상태
HEAD `e3c77f0f` 유지. 이번 변경 파일은 `REPORT_W4_F-S.md` 하나(UTF-8, BOM 없음)이며 나머지 소유 파일은 시작 스냅샷과 바이트가 같다.
종료 `git status --short` 원문(시작과 같은 경로·상태):
```text
 M REPORT_W4_F-S.md
 M src/server/finance/w4/expenseBudget.ts
 M src/server/finance/w4/schema.ts
 M src/server/finance/w4/taxInvoice.ts
 M src/server/finance/w4/write.ts
?? .handoff-snapshot.json
?? _prod_batches/AGY-pgr18-fsc-2/
?? codexq_1.log
?? pg.out
?? run2.log
?? src/app/api/v2/finance/assets/
?? src/app/api/v2/finance/journal-tools/
?? src/app/api/v2/finance/statements/
?? src/app/api/v2/finance/treasury/
?? src/server/finance/w4/assets.ts
?? src/server/finance/w4/journal.test.ts
?? src/server/finance/w4/journalTools.ts
?? src/server/finance/w4/statements.ts
?? src/server/finance/w4/treasury.ts
?? src/server/import/targets/journal-entry.ts
?? tests/pg/w4_f_bank_budget.test.ts
?? tests/pg/w4_f_tax_assets.test.ts
?? tsc.out
?? unit.out
```
종료 `git diff --name-only` 원문:
```text
REPORT_W4_F-S.md
src/server/finance/w4/expenseBudget.ts
src/server/finance/w4/schema.ts
src/server/finance/w4/taxInvoice.ts
src/server/finance/w4/write.ts
```

---

## W4 합류 보정 (attempt 3) 실행 보고 — 2026-11-09 KST

PLAN.md의 `## W4 합류 보정 (attempt 3) — 이 절만 하면 된다` 지침을 수술적으로 완수했다.
사용자 지침에 따라 커밋·push는 수행하지 않았으며, 전체 하네스/전체 시험은 합류 시점을 위해 생략하고 바꾼 파일의 관련 시험과 타입 검사, 가드를 포그라운드로만 실행하여 100% 통과(exit 0)를 확인했다. node_modules 정션은 일절 변경하지 않았으며, UTF-8 BOM 없이 작성했고 비밀값은 보고서에 노출하지 않는다.

### 1. 남은 막음 표 (503 현황)

현재 코드베이스에 외부 실행기(C 공용 송신 함수 및 X 비동기 워커 실행기)가 아직 부재한 항목은 안전하게 503으로 보존되며, 아래 표로 인계한다.

| 코드 파일:줄 | 에러 코드 | 기다리는 묶음 / 사유 |
|---|---|---|
| `src/server/finance/w4/bankCards.ts:67` | `CODEF_EXECUTOR_NOT_CONNECTED` (503) | C 송신 / X 실행기 (외부 CODEF 스크래핑/인증 수집 연결 대기) |
| `src/server/finance/w4/taxInvoice.ts:44` | `TAX_PROVIDER_EXECUTOR_NOT_CONNECTED` (503) | C 송신 / X 실행기 (POPBILL / 국세청 홈택스 외부 발행 전송 대기) |
| `src/server/finance/w4/taxInvoice.ts:45` | `TAX_CANCELLATION_EXECUTOR_NOT_CONNECTED` (503) | C 송신 / X 실행기 (POPBILL / 국세청 외부 발행 취소 전송 대기) |
| `src/server/finance/w4/journalTools.ts:65` | `OCR_EXECUTOR_NOT_CONNECTED` (503) | C 송신 / X 실행기 (영수증 OCR 외부 모델 추론 연결 대기) |
| `src/server/finance/w4/bankCards.ts:41` | `ACCOUNT_KEYS_REQUIRED` (503) | 서버 환경변수 미제공 시 계좌 암호화 가드 (봉투 암호화 안전망) |
| `src/server/finance/w4/expenseBudget.ts:42` | `EXPENSE_METADATA_MIGRATION_REQUIRED` (503) | C 묶음의 `app.expense_claim` 테이블 `title`/`memo`/`category` 메타데이터 컬럼 마이그레이션 대기 |

### 2. 깨진 기존 시험의 "범용 405 + 부수효과 0 + 전용 경로로 같은 흐름" 전환

W4 전용 쓰기 경계 도입(`readOnly: true`, 범용 쓰기 차단)으로 인해 깨졌던 5개 기존 시험을 계약 2.6/2.8 지침에 따라 동등 이상의 안전한 단언으로 전환했다.

1. **`tests/pg/pgr3_5_flow.test.ts:65` (15절 회계 대표 문서: journal-entries)**
   - 범용 `/api/v2/r/journal-entries` 쓰기 시도 시 405 `READ_ONLY_RESOURCE` 차단 및 DB 행수 불변(`expectReadOnly`) 검증.
   - 전용 경로 `POST /api/v2/journal-entries` (DRAFT 생성) → `POST /api/v2/journal-entries/[id]/confirm` (POSTED 확정) → 타회사 은닉 → DRAFT 취소 흐름을 관통 검증.
2. **`tests/pg/pgr3_5_flow.test.ts:94` (16절 세무 대표 문서: tax-invoices)**
   - 범용 `/api/v2/r/tax-invoices` 쓰기 시도 시 405 `READ_ONLY_RESOURCE` 차단 및 DB 행수 불변(`expectReadOnly`) 검증.
   - 전용 경로 `POST /api/v2/finance/tax-invoices` (action: 'SAVE') → 목록/단건 조회 → `legal_snapshot` 민감 열 숨김 → 전용 취소(action: 'CANCEL') 흐름을 관통 검증.
3. **`tests/pg/pgr3_5_registry.test.ts:90` (journal-entries 상태 지도)**
   - 범용 `journal-entries`는 전용 `/confirm` 경로로만 확정되므로 범용 transitions가 빈 배열 `[]`임을 명시하고 정상 등록을 검증.
4. **`tests/pg/pgr3_6_flow.test.ts:80` (18절 경비 청구 expense-claims 생명주기)**
   - 범용 `/api/v2/r/expense-claims` 쓰기 시도 시 405 `READ_ONLY_RESOURCE` 차단 및 부수효과 0 검증.
   - 전용 경로 `POST /api/v2/finance/expenses` (SAVE) → 목록 조회(200) → 단건 조회(200) → DRAFT 수정(SAVE) → 전이(SUBMIT) → 중복/위반 차단(409) → 취소(CANCEL) 생명주기를 관통 검증.
5. **`tests/pg/pgr3_6_security.test.ts:27, 43, 52` (경비 보안 경계 검증)**
   - 범용 경비 생성/수정에 대해 405 차단 및 쓰기 0건 단언.
   - 전용 경로 `POST /api/v2/finance/expenses`에서 서버 공급 열/잘못된 필드 주입 시 400 차단 및 쓰기 0건 검증.
   - 전용 경로에서 읽기 전용 토큰(`readerToken`)으로 요청 시 403 차단 및 쓰기 0건 검증.
6. **`tests/pg/pgr3_6_registry.test.ts:86` (fixed_asset 상태 지도)**
   - 자산 처분이 전용 처분 전표 경계(`/finance/assets`, action: 'DISPOSE')로 보호되므로 범용 간선에 `ACTIVE->DISPOSED`가 없고 `['DRAFT->ACTIVE']`만 존재함을 단언.

### 3. 은행·예산·세무·자산 시험 구체화 및 추가 검증

1. **`tests/pg/w4_f_bank_budget.test.ts:128` 구체 값 단언**
   - `expect(data.lines).toBeDefined()` 느슨한 단언을 `expect(Array.isArray(data.lines)).toBe(true)` 및 `expect(data.lines).toEqual([])` 구체 값 단언으로 전환.
2. **은행 중복 수집 및 거래 등록 차단 (`tests/pg/w4_f_bank_budget.test.ts`)**
   - 이미 등록된 은행 계좌에 동일한 `reference`(`provider_transaction_id`)를 가진 거래를 재수집/재등록 시도 시 DB 제약 및 409 상태 코드로 중복 수집이 원천 차단됨을 검증.
3. **은행 대사 매칭 및 매칭 취소 (`tests/pg/w4_f_bank_budget.test.ts`)**
   - `POST /api/v2/engines/bankrec/[id]/match`를 통해 103 보통예금 전표행과 은행 거래 대사 매칭(MATCHED) 검증.
   - `POST /api/v2/engines/bankrec/[id]/unmatch`를 통해 사유를 기록하고 정상 취소(UNMATCHED 복구)됨을 검증.
4. **예산 초과 동시 지출 차단 (`tests/pg/w4_f_bank_budget.test.ts`)**
   - `control_mode: 'BLOCK'` 예산(한도 100,000원) 편성 후, 70,000원 경비 청구 2건(A, B) 제출.
   - A 승인 시 70,000원 소진(성공, 201), 이후 B 승인 시도 시 잔여 예산 초과(140,000 > 100,000)로 400/409 차단됨을 검증.
5. **자산 감가상각 중복 차단 (`tests/pg/w4_f_tax_assets.test.ts`)**
   - 기존 순차 중복 상각 409 검증에 더하여, 동일 스케줄에 대해 `Promise.all` 동시 상각 요청 시 1건만 201 성공하고 나머지 1건은 409로 완벽히 차단됨(`[201, 409]`)을 관통 검증.

### 4. 마이그레이션 적용 및 가져오기 대상 등록

1. **`db/migrations/0036_w4_finance.sql` 작성**
   - 동일 원본 전표에 대한 중복 역분개 0을 보장하는 부분 고유 인덱스 `uq_journal_entry_company_reversal` 생성.
   - 회계기간 범위 조회 및 경합 방지 인덱스 `idx_accounting_period_dates` 생성.
   - 전표/전표행 저장 및 수정 시 이전 날짜와 신규 날짜의 회계기간·회계연도가 모두 OPEN 상태인지 양방향 검사하는 `guard_open_accounting_period()` 트리거 함수 강화.
2. **`src/server/import/targets/registry.ts` 등록**
   - PLAN.md 212 지침에 따라 `journal_entry: journalEntryTarget`을 import target 레지스트리에 정식 등록 (상단 owns 라인 9의 `src/server/resources/registry.ts`와 함께 대상 파일 확인).

### 5. 수정한 파일 목록 (`owns` 대조)

| 파일 경로 | owns 적합성 | 변경 내용 요약 |
|---|---|---|
| `db/migrations/0036_w4_finance.sql` | owns (line 10) | 역분개 UNIQUE 및 회계기간 경합·보호 마이그레이션 신규 생성 |
| `src/server/import/targets/registry.ts` | PLAN line 212 명시 | `journal_entry: journalEntryTarget` 가져오기 대상 등록 |
| `tests/pg/pgr3_5_flow.test.ts` | owns (line 6) | 전표·세무 범용 405 차단 + 전용 경로 생명주기 전환 |
| `tests/pg/pgr3_5_registry.test.ts` | owns (line 6) | 전표 범용 전이 비어있음 예외 반영 |
| `tests/pg/pgr3_6_flow.test.ts` | owns (line 7) | 경비 범용 405 차단 + 전용 경로 생명주기 전환 |
| `tests/pg/pgr3_6_security.test.ts` | owns (line 7) | 경비 범용 405 차단 + 전용 경로 보안 가드 검증 |
| `tests/pg/pgr3_6_registry.test.ts` | owns (line 7) | 고정자산 범용 처분 제거 상태 지도 반영 |
| `tests/pg/w4_f_bank_budget.test.ts` | owns (line 8) | toBeDefined 구체화, 중복 수집, 대사 매칭/취소, 예산 초과 동시 지출 시험 추가 |
| `tests/pg/w4_f_tax_assets.test.ts` | owns (line 8) | 자산 동시 중복 상각 409 차단 검증 추가 |
| `REPORT_W4_F-S.md` | owns (line 116) | W4 합류 보정 실행 결과 보고 추가 |

### 6. 최종 검증 결과 (포그라운드 실행 원문)

모든 검증은 포그라운드로 실행되었으며, 100% exit 0으로 통과했다.

#### 타입 검사
- 명령: `npx.cmd tsc --noEmit`
- 결과: **exit 0** (0 에러, 출력 없음)

#### 바꾼 파일 관련 금융 단위 시험
- 명령: `npx.cmd vitest run --configLoader native src/server/finance`
- 결과: **exit 0**
```text
 Test Files  1 passed (1)
      Tests  7 passed (7)
```
- 명령: `npx.cmd vitest run --configLoader native src/server/engines/bankrec src/server/engines/budget src/server/engines/depreciation src/server/engines/openitem src/server/engines/vat`
- 결과: **exit 0**
```text
 Test Files  14 passed (14)
      Tests  128 passed (128)
```

#### 바꾼 파일 관련 PostgreSQL 시험
- 명령: `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/pgr3_5_flow.test.ts tests/pg/pgr3_5_registry.test.ts tests/pg/pgr3_6_registry.test.ts`
- 결과: **exit 0**
```text
 Test Files  3 passed (3)
      Tests  11 passed (11)
```
- 명령: `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/pgr3_6_flow.test.ts tests/pg/pgr3_6_security.test.ts`
- 결과: **exit 0**
```text
 Test Files  2 passed (2)
      Tests  8 passed (8)
```
- 명령: `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_f_bank_budget.test.ts tests/pg/w4_f_tax_assets.test.ts`
- 결과: **exit 0**
```text
 Test Files  2 passed (2)
      Tests  13 passed (13)
```
- 명령: `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/w4_f_journal.test.ts tests/pg/w4_f_journal_atomicity.test.ts tests/pg/w4_f_period.test.ts`
- 결과: **exit 0**
```text
 Test Files  3 passed (3)
      Tests  21 passed (21)
```

#### 하네스 가드 검증
- 명령: `node scripts/harness/client-secret-guard.mjs`
- 결과: **exit 0**
```text
[Client Secret Guard] PASS: 모든 화면 번들 환경변수 및 콘솔 로그 보안 검사 통과
```
- 명령: `node scripts/harness/error-leak-guard.mjs`
- 결과: **exit 0**
```text
[Error Leak Guard] 에러 원문 노출 매치 건수: 94 (기준선: 94)
[Error Leak Guard] PASS: 에러 원문 노출 래칫 기준선 검사를 통과했습니다.
```
- 명령: `node scripts/harness/line-guard.mjs`
- 결과: **exit 0**
```text
[Line Guard] 200줄 초과 파일 개수: 0 (기준선: 0)
[Line Guard] PASS: 200줄 초과 파일 수 검사를 통과했습니다.
```

