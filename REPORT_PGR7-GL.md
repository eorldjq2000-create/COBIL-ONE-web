# REPORT_PGR7-GL

## 1. 재개 범위와 변경 파일

PLAN.md attempt 2의 시험 보강 4항목을 처리했다. 기존 구현과 진행 중이던 시험을 먼저 확인했다.
커밋·push·전체 하네스는 실행하지 않았다. 시험은 모두 포그라운드에서 순차 실행했다.

이번 실행에서 편집한 파일은 다음 3개이며 모두 owns 안이다.

- `tests/pg/pgr7_ledger_gl.test.ts`: 214줄에서 149줄로 분리. 기존 4개 시험과 단언 유지.
- `tests/pg/pgr7_ledger_gl_boundaries.test.ts`: 신규 133줄. 총계정원장 시작일·회사 격리 시험 2개 이관 및 보강.
- `REPORT_PGR7-GL.md`: 실제 시험 결과와 검증 명령 기록 갱신.

총계정원장 경계 시험은 자체 전표로 from 전날 10000원 기초잔액, from 당일 차변 55000원,
to 당일 대변 5000원, to 익일 차변 7000원을 준비한다. 거래 2건, 누적잔액 65000/60000원,
마감잔액 60000원과 전표 ID를 검증해 기간 밖 거래의 혼입도 막는다.
회사 격리 시험은 A/B사의 기초·당기 전표를 직접 준비한다. A사 잔액 25000/20000원,
B사 잔액 900000/1677777원과 거래 ID·금액을 검증한다. B사 정상 조회는 200,
A사에서 B사 계정 조회는 404이며 A사 응답에 B사 거래가 포함되지 않는다.

시산표의 from 당일 시험과 경계 시험의 자체 기초 전표(2026-06-14, 10000원)는 재개 시 이미 있었다.
`pgr7_ledger_tb.test.ts`는 단언과 데이터를 그대로 유지하고 단독 실행으로 확인했다.
구현 6개 파일, fixture, 시산표·parity 시험, PLAN.md의 SHA-256은 시작 시점과 같다.
시작 전에 있던 `.handoff-snapshot.json`, `_prod_batches/AGY-pgr7-gl-1/`, `agy_run.log`도 편집하지 않았다.

## 2. 전체 산출물 목록

줄 수는 LF 개수 기준이며 모든 소스·시험 파일이 200줄 미만, UTF-8 BOM 없음이다.

| 파일 | 줄 수 | 이번 실행 |
| --- | ---: | --- |
| `src/server/finance/ledger/types.ts` | 70 | 기존 유지 |
| `src/server/finance/ledger/trialBalanceService.ts` | 116 | 기존 유지 |
| `src/server/finance/ledger/generalLedgerService.ts` | 184 | 기존 유지 |
| `src/server/finance/ledger/index.ts` | 3 | 기존 유지 |
| `src/app/api/v2/ledger/trial-balance/route.ts` | 22 | 기존 유지 |
| `src/app/api/v2/ledger/general-ledger/route.ts` | 25 | 기존 유지 |
| `tests/pg/fixtures/pgr7_ledger_env.ts` | 182 | 기존 유지 |
| `tests/pg/pgr7_ledger_tb.test.ts` | 183 | 기존 유지 |
| `tests/pg/pgr7_ledger_gl.test.ts` | 149 | 분리 |
| `tests/pg/pgr7_ledger_gl_boundaries.test.ts` | 133 | 추가 |
| `tests/pg/pgr7_ledger_parity.test.ts` | 153 | 기존 유지 |
| `REPORT_PGR7-GL.md` | 200줄 미만 | 갱신 |

## 3. 시험 이름·통과 수 (이번 실행 원문)

실행: `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/pgr7_ledger_ --reporter=verbose`

```text
 ✓ tests/pg/pgr7_ledger_gl_boundaries.test.ts > PGR7 General Ledger Boundaries API > 기간 시작일(from) 당일 전표가 period 에 포함됨 55ms
 ✓ tests/pg/pgr7_ledger_gl_boundaries.test.ts > PGR7 General Ledger Boundaries API > 다른 회사 전표는 일체 보이지 않음 40ms
 ✓ tests/pg/pgr7_ledger_parity.test.ts > PGR7 Ledger Parity: DB Trial Balance vs Old buildTrialBalance > 대조 쌍 1: 기초 잔액만 있는 단일 거래 세트 34ms
 ✓ tests/pg/pgr7_ledger_parity.test.ts > PGR7 Ledger Parity: DB Trial Balance vs Old buildTrialBalance > 대조 쌍 2: 당기 거래만 있는 복수 거래 세트 (매출 + 비용) 12ms
 ✓ tests/pg/pgr7_ledger_parity.test.ts > PGR7 Ledger Parity: DB Trial Balance vs Old buildTrialBalance > 대조 쌍 3: 기초 잔액과 당기 거래가 공존하는 복합 거래 세트 13ms
 ✓ tests/pg/pgr7_ledger_tb.test.ts > PGR7 Ledger Trial Balance API > 권한 없는 사용자 요청 시 403 반환 28ms
 ✓ tests/pg/pgr7_ledger_tb.test.ts > PGR7 Ledger Trial Balance API > DRAFT 전표는 집계에서 완전 제외 34ms
 ✓ tests/pg/pgr7_ledger_tb.test.ts > PGR7 Ledger Trial Balance API > 기간 경계: from 전날은 opening, from/to 당일은 period, to 익일은 제외 31ms
 ✓ tests/pg/pgr7_ledger_tb.test.ts > PGR7 Ledger Trial Balance API > 기간 시작일(from) 당일 전표가 period 에 포함됨 21ms
 ✓ tests/pg/pgr7_ledger_tb.test.ts > PGR7 Ledger Trial Balance API > 차변 합 = 대변 합 검증 및 normal_side CREDIT 계정의 잔액 부호 20ms
 ✓ tests/pg/pgr7_ledger_tb.test.ts > PGR7 Ledger Trial Balance API > 다른 회사 전표는 일체 보이지 않음 26ms
 ✓ tests/pg/pgr7_ledger_gl.test.ts > PGR7 General Ledger API > 권한 없는 사용자 요청 시 403 반환 18ms
 ✓ tests/pg/pgr7_ledger_gl.test.ts > PGR7 General Ledger API > DRAFT 제외 및 기간 경계(opening_balance, rows, closing_balance) 44ms
 ✓ tests/pg/pgr7_ledger_gl.test.ts > PGR7 General Ledger API > normal_side CREDIT 계정 running_balance 누적 검증 7ms
 ✓ tests/pg/pgr7_ledger_gl.test.ts > PGR7 General Ledger API > limit 및 cursor 페이징 동작 검증 14ms

 Test Files  4 passed (4)
      Tests  15 passed (15)
```

## 4. 단독 실행 검증

각 명령의 exit code는 0이다. 이름 필터 때문에 선택되지 않은 나머지 시험만 skipped다.

| 실제 명령 | 실제 시험 집계 |
| --- | --- |
| `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/pgr7_ledger_tb.test.ts -t '기간 경계: from 전날은 opening, from/to 당일은 period, to 익일은 제외'` | `Tests  1 passed \| 5 skipped (6)` |
| `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/pgr7_ledger_tb.test.ts -t '기간 시작일'` | `Tests  1 passed \| 5 skipped (6)` |
| `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/pgr7_ledger_gl_boundaries.test.ts -t '기간 시작일'` | `Tests  1 passed \| 1 skipped (2)` |
| `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/pgr7_ledger_gl_boundaries.test.ts -t '다른 회사 전표는 일체 보이지 않음'` | `Tests  1 passed \| 1 skipped (2)` |

## 5. verify 각 명령 exit code

| 실제 명령 | exit code | 결과 |
| --- | ---: | --- |
| `npx.cmd tsc --noEmit -p .` | 0 | 출력 없음 |
| `npx.cmd vitest run --configLoader native -c vitest.pg.config.mts tests/pg/pgr7_ledger_ --reporter=verbose` | 0 | 4 files / 15 tests passed |
| `node scripts/harness/line-guard.mjs` | 0 | 200줄 초과 0, 기준선 0 |
| `npx.cmd eslint src/server/finance/ledger src/app/api/v2/ledger tests/pg --ext .ts --max-warnings=0` | 2 | flat config에서 `--ext` 미지원 |
| `npx.cmd eslint 'src/server/finance/ledger/**/*.ts' 'src/app/api/v2/ledger/**/*.ts' 'tests/pg/**/*.ts' --max-warnings=0` | 0 | 같은 범위의 모든 `.ts` 검사, 출력 없음 |
| `node scripts/harness/error-leak-guard.mjs` | 0 | 94, 기준선 94 |
| `node scripts/harness/route-params-guard.mjs` | 0 | 58, 기준선 58 |
| `node scripts/harness/kst-guard.mjs` | 0 | A=81/B=2/C=1, 기준선 A=82/B=2/C=1 |
| `git diff --name-only --diff-filter=MD 7b17d13c -- tests/pg` 후 빈 결과 단언 | 0 | 기존 추적 시험 수정·삭제 없음 |
| `git diff --check` | 0 | 공백 오류 없음 |

마지막 계약 명령의 `test -z`는 PowerShell에서 아래와 같이 실제 결과가 비었는지 검사했다.

```powershell
$changedExisting = @(git diff --name-only --diff-filter=MD 7b17d13c -- tests/pg)
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
if ($changedExisting.Count -ne 0) { $changedExisting; exit 1 }
Write-Output 'PASS: no modified/deleted existing tests since 7b17d13c'
exit 0
```

## 6. 실행 환경 조정과 실패 기록

- PowerShell이 `npx.ps1` 실행을 정책으로 차단해 `npx.cmd`를 사용했다. 정책·설정 파일은 변경하지 않았다.
- 기본 Vitest loader의 단독 시험 실행은 공유 `node_modules/.vite-temp` 쓰기 EPERM으로 exit 1이었다.
  `--configLoader native`로 같은 설정과 시험을 실행해 통과했다. 저장소 설정을 변경하거나 시험을 제외하지 않았다.
- ESLint 원문 명령의 exit 2를 위 표에 보존했다. 활성 flat config와 규칙은 유지하고 `.ts` glob으로 동일 범위를 검사했다.
- 시작일 이름 전체의 괄호를 `-t` 정규식으로 넘긴 실행은 전부 skipped였다. 이를 통과로 세지 않고,
  `-t '기간 시작일'`로 다시 실행해 양쪽 API에서 실제 1 passed를 확인했다.
- 강화된 회사 격리 시험을 A사 자체 전표 준비 전에 실행했을 때 exit 1을 확인했다.
  이 실패는 구현 결함이 아니라 독립적인 시험 데이터 미준비였으며 다음 단언을 약화하지 않고 데이터를 보완했다.

```text
AssertionError: expected '0' to be '25000' // Object.is equality
Expected: "25000"
Received: "0"
Test Files  1 failed (1)
     Tests  1 failed | 1 skipped (2)
```

해당 시험 안에서 A사 전표를 직접 생성한 후 동일 단언으로 단독·전체 실행 모두 통과했다.
PLAN 2차 요청 항목은 모두 처리했다. 전체 하네스는 사용자 지시로 실행하지 않았다.
