# CX-FLAKY 실행 보고서

## 계약과 실행 조건

- 계약: `PLAN.md`의 세 시험 병목 측정, 원인 제거, 각 파일 5회 반복과 전체 단위 시험 동시 실행.
- 계약 verify 원문: `npx tsc --noEmit && npx vitest run`.
- 본문 추가 검증: `npx vitest run -c vitest.ui.config.mts`, `npx vitest run -c vitest.pg.config.mts`.
- 모든 시험은 붙어 있는 포그라운드 부모 프로세스의 자식으로 실행한다. detached/job/백그라운드 실행, 커밋, push, 배포, 하위 에이전트 사용 없음.
- 비밀값 출력 및 MFA 시크릿 복호화 없음. 시험 출력은 환경변수 비밀값·이메일·개인키·Bearer·JWT·DB URL·해시를 가린 뒤 임시 증적 파일에 쓴다.
- 시작 전 Postgres TCP 확인 원문: `Postgres TCP 127.0.0.1:5432: OPEN`.
- 앞선 작업 트리의 세 시험 수정과 `src/test/cxFlaky.mjs`를 이어받았다. 기존 `_prod_batches/AGY-cx-flaky-1/`, `codex1.log`, `codex2.log`, `run1.log`는 그대로 둔다.

## 변경 파일과 이유

| 파일 | 변경과 보존한 검증 |
|---|---|
| `src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx` | 합계와 무관한 Recharts만 격리한다. 실제 `FinanceClientWrapper → useExpenseDashboard → v2` 조회, 경비 문자열 합계/null 처리, 두 카드 렌더와 기존 단언은 유지한다. 렌더/대기 시간 측정은 `CX_FLAKY_PROFILE`로 제어한다. |
| `src/lib/excel/excelEngine.test.ts` | 실제 ExcelJS를 수집 단계에서 import한다. 실제 `loadExcelJsEngine`과 `Workbook/addWorksheet`, 스크립트 미주입, 서버 null, 엔진 재사용을 계속 검증한다. 반환 엔진과 실제 패키지의 동일성 단언 1개를 추가한다. |
| `apps/admin/src/lib/rateLimit.test.ts` | 실제 환불 POST 라우트를 수집 단계에서 import하고 목을 `vi.hoisted`로 초기화한다. 실제 카운터를 20회 채운 뒤 동일한 라우트를 호출하며 429, 오류 코드, limit 20, 쓰기 0회 단언을 보존한다. 정적 import 이후의 프로파일에서는 존재하지 않는 import 구간을 표시하지 않는다. |
| `src/test/cxFlaky.mjs` | 단독/동시 측정, 5회 반복+전체 시험 동시 실행, 최종 검증 및 하네스 실행과 비식별 증적 저장. 설정 로더는 환경변수로 명시할 때만 바꾼다. |
| `src/test/cxFlakyBefore.mjs` | HEAD의 원본 시험에 시간 측정만 추가한 별도 파일을 생성해 비교한다. 기존 수정 파일은 덮어쓰지 않는다. 종료 시 생성 파일만 삭제한다. |
| `src/test/vitestReadOnlyConfig.mjs` | 읽기 전용 의존성 폴더에서 하네스의 Vitest CLI에 `--configLoader runner`를 명시적으로 추가하는 preload. 시험 범위·제한 시간·단언·게이트는 바꾸지 않는다. |
| `REPORT_CX-FLAKY.md` | 계약 이행 결과, 원문 증적과 범위 밖 장애를 기록한다. |

모두 `owns` 안이다. 운영 소스·권한·DB 스키마 변경, 기능 삭제, 새 503, 기존 단언 삭제/완화, skip, 시간 제한 증가는 없다.
기존 UI 조회 timeout 10000ms, UI 시험 timeout 5000ms, Excel 첫 시험 timeout 15000ms를 유지한다.

## 원인 조사

1. UI: `src/app/[lang]/finance/components/GrossMarginCard.tsx:10`에서 실제 Recharts를 지연 import한다. 첫 합계가 표시돼도 해당 import가 계속 진행되므로 다음 null 시험의 대기와 겹친다. 원본 단독 실행에서 null 시험이 10903ms 걸리고 `Test timed out in 5000ms.`로 실패했다. 원본 동시 실행에서도 null 조회 대기가 1866.8ms였다. 전체 Provider를 제거하거나 경비 훅을 목으로 바꾸지 않고, 무관한 차트 라이브러리 로딩만 격리했다.
2. Excel: `src/lib/excel/excelEngine.ts:12`의 실제 패키지 import가 첫 시험 본문에 포함된다. 원본 단독 2744.8ms, 동시 1814.9ms를 소비했다. 실제 패키지 로딩은 수집 단계로 옮기고 로더의 반환값과 Workbook 동작은 계속 실행한다.
3. 환불: 원본 단독 실행 준비 0.1ms, import 1898.6ms, 요청 처리 1.7ms였다. 원본 동시 실행은 각각 0.1/1811.6/1.6ms였다. 실제 라우트를 수집 단계에서 로드해 요청의 제한 시간에서 모듈 변환 비용을 분리했다. 레이트리밋 구현이나 라우트의 인증/DB 처리는 바꾸지 않았다.
4. 환경: 기본 설정 번들러는 `node_modules/.vite-temp`에 임시 설정을 쓰다가 EPERM으로 종료했다. 설정의 내용과 시험 수를 유지하는 `--configLoader runner`로 비교한다. 기본 명령 실패와 우회 옵션을 숨기지 않는다.

단독/동시 실행 시간은 호스트 부하와 캐시에 따라 달라진다. 이 수치만으로 일정 비율의 전체 실행 시간 개선을 주장하지 않는다. 수집 단계 시간은 Vitest `Duration`의 `import`에 남는다.

## 증적 위치와 실행 명령

- 초기 수정 상태 측정: 임시 폴더 `cx-flaky-rXVOfF`.
- 기본 설정 로더의 EPERM 증적: 임시 폴더 `cx-flaky-bN4gVI`.
- HEAD 원본 + 시간 측정: 임시 폴더 `cx-flaky-9AeLdX`.
- 5회 반복 + 전체 단위 시험: 임시 폴더 `cx-flaky-Fr8UQW`.
- 공통 위치: `C:/Users/cs376/AppData/Local/Temp/`; 각 폴더에 마스킹된 명령별 로그와 `results.jsonl`이 있다.

실행 명령 원문(PowerShell):

```powershell
node src/test/cxFlaky.mjs baseline
node src/test/cxFlakyBefore.mjs
$env:CX_FLAKY_CONFIG_LOADER='runner'; node src/test/cxFlakyBefore.mjs
$env:CX_FLAKY_CONFIG_LOADER='runner'; node src/test/cxFlaky.mjs stress
```

## 변경 전/후 측정 원문

원본 HEAD 시험 + 측정만 추가(단독 및 세 파일 동시 실행):

```text
[single-finance] START 2026-11-09T18:02:43.190Z cwd=. npx vitest run -c vitest.ui.config.mts src/components/finance/__tests__/expenseDashboardTotals.cx-baseline.ui.test.tsx --reporter=verbose --configLoader runner
[single-finance] END exit=1 wall=25.61s
CX_PROFILE finance sum render=26.4ms wait=91.5ms
 × src/components/finance/__tests__/expenseDashboardTotals.cx-baseline.ui.test.tsx > 재무 대시보드 경비 합계 v2 > 경비 한 건이 null이면 합계에 금액 미제공을 표시하고 숫자를 표시하지 않는다 10903ms
 ✓ src/components/finance/__tests__/expenseDashboardTotals.cx-baseline.ui.test.tsx > 재무 대시보드 경비 합계 v2 > ExpenseRiskCard와 NetIncomeCard는 fixedExpense가 null이면 준비 중을 표시한다 15ms
 FAIL  src/components/finance/__tests__/expenseDashboardTotals.cx-baseline.ui.test.tsx > 재무 대시보드 경비 합계 v2 > 경비 한 건이 null이면 합계에 금액 미제공을 표시하고 숫자를 표시하지 않는다
Error: Test timed out in 5000ms.
 Test Files  1 failed (1)
      Tests  1 failed | 3 passed (4)
   Duration  18.62s (transform 1.30s, setup 0ms, import 3.22s, tests 11.07s, environment 3.67s)

[single-excel] START 2026-11-09T18:03:08.813Z cwd=. npx vitest run src/lib/excel/excelEngine.cx-baseline.test.ts --reporter=verbose --configLoader runner
[single-excel] END exit=0 wall=12.08s
CX_PROFILE excel load=2744.8ms
 ✓ src/lib/excel/excelEngine.cx-baseline.test.ts > loadExcelJsEngine > returns ExcelJS namespace with Workbook constructor and does not inject script to document.head 2757ms
 ✓ src/lib/excel/excelEngine.cx-baseline.test.ts > loadExcelJsEngine > returns null when running in server environment without window 1ms
 Test Files  1 passed (1)
      Tests  3 passed (3)
   Duration  3.77s (transform 52ms, setup 0ms, import 121ms, tests 2.76s, environment 0ms)

[single-admin] START 2026-11-09T18:03:20.904Z cwd=apps/admin npx vitest run src/lib/rateLimit.cx-baseline.test.ts --reporter=verbose --configLoader runner
[single-admin] END exit=0 wall=11.96s
CX_PROFILE refund prepare=0.1ms import=1898.6ms request=1.7ms
 ✓ src/lib/rateLimit.cx-baseline.test.ts > 6~10: Route Rate Limiting Tests > 7. 🔴 refund 한도 초과: 429, Firestore 쓰기 0회 1902ms
 Test Files  1 passed (1)
      Tests  12 passed (12)
   Duration  3.22s (transform 206ms, setup 0ms, import 126ms, tests 2.27s, environment 0ms)

[concurrent-excel] START 2026-11-09T18:03:32.886Z cwd=. npx vitest run src/lib/excel/excelEngine.cx-baseline.test.ts --reporter=verbose --configLoader runner
[concurrent-excel] END exit=0 wall=10.98s
CX_PROFILE excel load=1814.9ms
 ✓ src/lib/excel/excelEngine.cx-baseline.test.ts > loadExcelJsEngine > returns ExcelJS namespace with Workbook constructor and does not inject script to document.head 1825ms
 ✓ src/lib/excel/excelEngine.cx-baseline.test.ts > loadExcelJsEngine > returns null when running in server environment without window 0ms
 Test Files  1 passed (1)
      Tests  3 passed (3)
   Duration  2.67s (transform 46ms, setup 0ms, import 91ms, tests 1.83s, environment 0ms)

[concurrent-admin] START 2026-11-09T18:03:32.905Z cwd=apps/admin npx vitest run src/lib/rateLimit.cx-baseline.test.ts --reporter=verbose --configLoader runner
[concurrent-admin] END exit=0 wall=11.12s
CX_PROFILE refund prepare=0.1ms import=1811.6ms request=1.6ms
 ✓ src/lib/rateLimit.cx-baseline.test.ts > 6~10: Route Rate Limiting Tests > 7. 🔴 refund 한도 초과: 429, Firestore 쓰기 0회 1815ms
 Test Files  1 passed (1)
      Tests  12 passed (12)
   Duration  3.08s (transform 217ms, setup 0ms, import 123ms, tests 2.17s, environment 0ms)

[concurrent-finance] START 2026-11-09T18:03:32.864Z cwd=. npx vitest run -c vitest.ui.config.mts src/components/finance/__tests__/expenseDashboardTotals.cx-baseline.ui.test.tsx --reporter=verbose --configLoader runner
[concurrent-finance] END exit=0 wall=18.68s
CX_PROFILE finance sum render=23.5ms wait=74.7ms
CX_PROFILE finance null render=2.7ms wait=1866.8ms
 ✓ src/components/finance/__tests__/expenseDashboardTotals.cx-baseline.ui.test.tsx > 재무 대시보드 경비 합계 v2 > 경비 한 건이 null이면 합계에 금액 미제공을 표시하고 숫자를 표시하지 않는다 1881ms
 ✓ src/components/finance/__tests__/expenseDashboardTotals.cx-baseline.ui.test.tsx > 재무 대시보드 경비 합계 v2 > ExpenseRiskCard와 NetIncomeCard는 fixedExpense가 null이면 준비 중을 표시한다 17ms
 Test Files  1 passed (1)
      Tests  4 passed (4)
   Duration  10.43s (transform 1.28s, setup 0ms, import 3.34s, tests 2.03s, environment 4.31s)
```

앞선 수정 상태의 단독/동시 실행(동일한 기존 단언, 본 실행에서 환불의 0ms import 표기만 제거):

```text
[single-finance] START 2026-11-09T17:58:24.892Z cwd=. npx vitest run -c vitest.ui.config.mts src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx --reporter=verbose --configLoader runner
[single-finance] END exit=0 wall=4.43s
CX_PROFILE finance sum render=13.8ms wait=48.3ms
CX_PROFILE finance null render=1.7ms wait=32.8ms
 ✓ src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx > 재무 대시보드 경비 합계 v2 > 경비 한 건이 null이면 합계에 금액 미제공을 표시하고 숫자를 표시하지 않는다 39ms
 ✓ src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx > 재무 대시보드 경비 합계 v2 > ExpenseRiskCard와 NetIncomeCard는 fixedExpense가 null이면 준비 중을 표시한다 5ms
 Test Files  1 passed (1)
      Tests  4 passed (4)
   Duration  2.17s (transform 522ms, setup 0ms, import 1.07s, tests 123ms, environment 765ms)

[single-excel] START 2026-11-09T17:58:29.326Z cwd=. npx vitest run src/lib/excel/excelEngine.test.ts --reporter=verbose --configLoader runner
[single-excel] END exit=0 wall=2.08s
CX_PROFILE excel load=0.2ms
 ✓ src/lib/excel/excelEngine.test.ts > loadExcelJsEngine > returns ExcelJS namespace with Workbook constructor and does not inject script to document.head 4ms
 ✓ src/lib/excel/excelEngine.test.ts > loadExcelJsEngine > returns null when running in server environment without window 0ms
 Test Files  1 passed (1)
      Tests  3 passed (3)
   Duration  501ms (transform 23ms, setup 0ms, import 321ms, tests 6ms, environment 0ms)

[single-admin] START 2026-11-09T17:58:31.412Z cwd=apps/admin npx vitest run src/lib/rateLimit.test.ts --reporter=verbose --configLoader runner
[single-admin] END exit=0 wall=2.22s
CX_PROFILE refund prepare=0.1ms import=0.0ms request=0.6ms
 ✓ src/lib/rateLimit.test.ts > 6~10: Route Rate Limiting Tests > 7. 🔴 refund 한도 초과: 429, Firestore 쓰기 0회 2ms
 Test Files  1 passed (1)
      Tests  12 passed (12)
   Duration  702ms (transform 105ms, setup 0ms, import 457ms, tests 63ms, environment 0ms)

[concurrent-excel] START 2026-11-09T17:58:33.634Z cwd=. npx vitest run src/lib/excel/excelEngine.test.ts --reporter=verbose --configLoader runner
[concurrent-excel] END exit=0 wall=2.35s
CX_PROFILE excel load=0.2ms
 ✓ src/lib/excel/excelEngine.test.ts > loadExcelJsEngine > returns ExcelJS namespace with Workbook constructor and does not inject script to document.head 5ms
 ✓ src/lib/excel/excelEngine.test.ts > loadExcelJsEngine > returns null when running in server environment without window 0ms
 Test Files  1 passed (1)
      Tests  3 passed (3)
   Duration  559ms (transform 25ms, setup 0ms, import 337ms, tests 8ms, environment 0ms)

[concurrent-admin] START 2026-11-09T17:58:33.639Z cwd=apps/admin npx vitest run src/lib/rateLimit.test.ts --reporter=verbose --configLoader runner
[concurrent-admin] END exit=0 wall=2.56s
CX_PROFILE refund prepare=0.1ms import=0.0ms request=0.7ms
 ✓ src/lib/rateLimit.test.ts > 6~10: Route Rate Limiting Tests > 7. 🔴 refund 한도 초과: 429, Firestore 쓰기 0회 2ms
 Test Files  1 passed (1)
      Tests  12 passed (12)
   Duration  759ms (transform 100ms, setup 0ms, import 449ms, tests 66ms, environment 0ms)

[concurrent-finance] START 2026-11-09T17:58:33.629Z cwd=. npx vitest run -c vitest.ui.config.mts src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx --reporter=verbose --configLoader runner
[concurrent-finance] END exit=0 wall=4.02s
CX_PROFILE finance sum render=15.2ms wait=49.9ms
CX_PROFILE finance null render=1.7ms wait=17.4ms
 ✓ src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx > 재무 대시보드 경비 합계 v2 > 경비 한 건이 null이면 합계에 금액 미제공을 표시하고 숫자를 표시하지 않는다 23ms
 ✓ src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx > 재무 대시보드 경비 합계 v2 > ExpenseRiskCard와 NetIncomeCard는 fixedExpense가 null이면 준비 중을 표시한다 7ms
 Test Files  1 passed (1)
      Tests  4 passed (4)
   Duration  2.24s (transform 523ms, setup 0ms, import 1.07s, tests 109ms, environment 825ms)
```

## 안정성 검증 원문

15회 반복과 전체 단위 시험 1회 모두 exit 0. 각 명령의 시작 시각과 전체 단위 시험의 시작/소요 시간으로 동시 실행을 확인한다. 기존 skip 1건은 src/lib/finance/taxInvoice/popbillSmoke.live.test.ts:8의 수동 실행 전용 live smoke 시험이며 새 skip은 없다.

```text
[full-unit] START 2026-11-09T18:05:28.724Z cwd=. npx vitest run --configLoader runner
[full-unit] END exit=0 wall=381.82s
 Test Files  1998 passed | 1 skipped (1999)
      Tests  12312 passed | 1 skipped (12313)
   Duration  369.44s (transform 69.12s, setup 0ms, import 3560.94s, tests 122.98s, environment 44.83s)
```

```text
[repeat-admin-1] START 2026-11-09T18:05:28.807Z cwd=apps/admin npx vitest run src/lib/rateLimit.test.ts --reporter=verbose --configLoader runner
[repeat-admin-1] END exit=0 wall=12.06s
CX_PROFILE refund prepare=0.1ms request=1.1ms
 ✓ src/lib/rateLimit.test.ts > 6~10: Route Rate Limiting Tests > 7. 🔴 refund 한도 초과: 429, Firestore 쓰기 0회 3ms
 Test Files  1 passed (1)
      Tests  12 passed (12)
   Duration  1.98s (transform 146ms, setup 0ms, import 1.26s, tests 93ms, environment 0ms)

[repeat-admin-2] START 2026-11-09T18:05:40.871Z cwd=apps/admin npx vitest run src/lib/rateLimit.test.ts --reporter=verbose --configLoader runner
[repeat-admin-2] END exit=0 wall=11.99s
CX_PROFILE refund prepare=0.1ms request=1.3ms
 ✓ src/lib/rateLimit.test.ts > 6~10: Route Rate Limiting Tests > 7. 🔴 refund 한도 초과: 429, Firestore 쓰기 0회 3ms
 Test Files  1 passed (1)
      Tests  12 passed (12)
   Duration  3.71s (transform 215ms, setup 0ms, import 2.63s, tests 139ms, environment 0ms)

[repeat-admin-3] START 2026-11-09T18:05:52.859Z cwd=apps/admin npx vitest run src/lib/rateLimit.test.ts --reporter=verbose --configLoader runner
[repeat-admin-3] END exit=0 wall=12.36s
CX_PROFILE refund prepare=0.1ms request=1.2ms
 ✓ src/lib/rateLimit.test.ts > 6~10: Route Rate Limiting Tests > 7. 🔴 refund 한도 초과: 429, Firestore 쓰기 0회 3ms
 Test Files  1 passed (1)
      Tests  12 passed (12)
   Duration  3.78s (transform 215ms, setup 0ms, import 2.66s, tests 141ms, environment 0ms)

[repeat-admin-4] START 2026-11-09T18:06:05.221Z cwd=apps/admin npx vitest run src/lib/rateLimit.test.ts --reporter=verbose --configLoader runner
[repeat-admin-4] END exit=0 wall=13.25s
CX_PROFILE refund prepare=0.2ms request=1.6ms
 ✓ src/lib/rateLimit.test.ts > 6~10: Route Rate Limiting Tests > 7. 🔴 refund 한도 초과: 429, Firestore 쓰기 0회 3ms
 Test Files  1 passed (1)
      Tests  12 passed (12)
   Duration  4.24s (transform 244ms, setup 0ms, import 3.08s, tests 165ms, environment 0ms)

[repeat-admin-5] START 2026-11-09T18:06:18.475Z cwd=apps/admin npx vitest run src/lib/rateLimit.test.ts --reporter=verbose --configLoader runner
[repeat-admin-5] END exit=0 wall=14.62s
CX_PROFILE refund prepare=0.2ms request=1.3ms
 ✓ src/lib/rateLimit.test.ts > 6~10: Route Rate Limiting Tests > 7. 🔴 refund 한도 초과: 429, Firestore 쓰기 0회 3ms
 Test Files  1 passed (1)
      Tests  12 passed (12)
   Duration  3.65s (transform 220ms, setup 0ms, import 2.55s, tests 143ms, environment 0ms)

[repeat-excel-1] START 2026-11-09T18:05:28.786Z cwd=. npx vitest run src/lib/excel/excelEngine.test.ts --reporter=verbose --configLoader runner
[repeat-excel-1] END exit=0 wall=11.81s
CX_PROFILE excel load=0.3ms
 ✓ src/lib/excel/excelEngine.test.ts > loadExcelJsEngine > returns ExcelJS namespace with Workbook constructor and does not inject script to document.head 6ms
 ✓ src/lib/excel/excelEngine.test.ts > loadExcelJsEngine > returns null when running in server environment without window 1ms
 Test Files  1 passed (1)
      Tests  3 passed (3)
   Duration  1.76s (transform 42ms, setup 0ms, import 1.13s, tests 9ms, environment 0ms)

[repeat-excel-2] START 2026-11-09T18:05:40.598Z cwd=. npx vitest run src/lib/excel/excelEngine.test.ts --reporter=verbose --configLoader runner
[repeat-excel-2] END exit=0 wall=11.34s
CX_PROFILE excel load=0.3ms
 ✓ src/lib/excel/excelEngine.test.ts > loadExcelJsEngine > returns ExcelJS namespace with Workbook constructor and does not inject script to document.head 10ms
 ✓ src/lib/excel/excelEngine.test.ts > loadExcelJsEngine > returns null when running in server environment without window 4ms
 Test Files  1 passed (1)
      Tests  3 passed (3)
   Duration  3.20s (transform 54ms, setup 0ms, import 2.20s, tests 17ms, environment 0ms)

[repeat-excel-3] START 2026-11-09T18:05:51.941Z cwd=. npx vitest run src/lib/excel/excelEngine.test.ts --reporter=verbose --configLoader runner
[repeat-excel-3] END exit=0 wall=11.87s
CX_PROFILE excel load=0.3ms
 ✓ src/lib/excel/excelEngine.test.ts > loadExcelJsEngine > returns ExcelJS namespace with Workbook constructor and does not inject script to document.head 9ms
 ✓ src/lib/excel/excelEngine.test.ts > loadExcelJsEngine > returns null when running in server environment without window 4ms
 Test Files  1 passed (1)
      Tests  3 passed (3)
   Duration  3.43s (transform 62ms, setup 0ms, import 2.39s, tests 16ms, environment 0ms)

[repeat-excel-4] START 2026-11-09T18:06:03.812Z cwd=. npx vitest run src/lib/excel/excelEngine.test.ts --reporter=verbose --configLoader runner
[repeat-excel-4] END exit=0 wall=12.35s
CX_PROFILE excel load=0.3ms
 ✓ src/lib/excel/excelEngine.test.ts > loadExcelJsEngine > returns ExcelJS namespace with Workbook constructor and does not inject script to document.head 11ms
 ✓ src/lib/excel/excelEngine.test.ts > loadExcelJsEngine > returns null when running in server environment without window 4ms
 Test Files  1 passed (1)
      Tests  3 passed (3)
   Duration  3.39s (transform 58ms, setup 0ms, import 2.43s, tests 18ms, environment 0ms)

[repeat-excel-5] START 2026-11-09T18:06:16.163Z cwd=. npx vitest run src/lib/excel/excelEngine.test.ts --reporter=verbose --configLoader runner
[repeat-excel-5] END exit=0 wall=14.72s
CX_PROFILE excel load=0.5ms
 ✓ src/lib/excel/excelEngine.test.ts > loadExcelJsEngine > returns ExcelJS namespace with Workbook constructor and does not inject script to document.head 12ms
 ✓ src/lib/excel/excelEngine.test.ts > loadExcelJsEngine > returns null when running in server environment without window 1ms
 Test Files  1 passed (1)
      Tests  3 passed (3)
   Duration  3.58s (transform 70ms, setup 0ms, import 2.48s, tests 15ms, environment 0ms)

[repeat-finance-1] START 2026-11-09T18:05:28.762Z cwd=. npx vitest run -c vitest.ui.config.mts src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx --reporter=verbose --configLoader runner
[repeat-finance-1] END exit=0 wall=17.55s
CX_PROFILE finance sum render=26.1ms wait=94.4ms
CX_PROFILE finance null render=2.0ms wait=41.3ms
 ✓ src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx > 재무 대시보드 경비 합계 v2 > 경비 한 건이 null이면 합계에 금액 미제공을 표시하고 숫자를 표시하지 않는다 51ms
 ✓ src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx > 재무 대시보드 경비 합계 v2 > ExpenseRiskCard와 NetIncomeCard는 fixedExpense가 null이면 준비 중을 표시한다 13ms
 Test Files  1 passed (1)
      Tests  4 passed (4)
   Duration  7.40s (transform 1.62s, setup 0ms, import 3.54s, tests 211ms, environment 2.99s)

[repeat-finance-2] START 2026-11-09T18:05:46.312Z cwd=. npx vitest run -c vitest.ui.config.mts src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx --reporter=verbose --configLoader runner
[repeat-finance-2] END exit=0 wall=18.81s
CX_PROFILE finance sum render=24.6ms wait=80.6ms
CX_PROFILE finance null render=2.8ms wait=43.7ms
 ✓ src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx > 재무 대시보드 경비 합계 v2 > 경비 한 건이 null이면 합계에 금액 미제공을 표시하고 숫자를 표시하지 않는다 53ms
 ✓ src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx > 재무 대시보드 경비 합계 v2 > ExpenseRiskCard와 NetIncomeCard는 fixedExpense가 null이면 준비 중을 표시한다 10ms
 Test Files  1 passed (1)
      Tests  4 passed (4)
   Duration  10.09s (transform 1.47s, setup 0ms, import 4.14s, tests 194ms, environment 4.93s)

[repeat-finance-3] START 2026-11-09T18:06:05.121Z cwd=. npx vitest run -c vitest.ui.config.mts src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx --reporter=verbose --configLoader runner
[repeat-finance-3] END exit=0 wall=21.18s
CX_PROFILE finance sum render=19.8ms wait=69.1ms
CX_PROFILE finance null render=2.7ms wait=34.8ms
 ✓ src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx > 재무 대시보드 경비 합계 v2 > 경비 한 건이 null이면 합계에 금액 미제공을 표시하고 숫자를 표시하지 않는다 50ms
 ✓ src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx > 재무 대시보드 경비 합계 v2 > ExpenseRiskCard와 NetIncomeCard는 fixedExpense가 null이면 준비 중을 표시한다 24ms
 Test Files  1 passed (1)
      Tests  4 passed (4)
   Duration  12.04s (transform 1.91s, setup 0ms, import 4.79s, tests 183ms, environment 6.03s)

[repeat-finance-4] START 2026-11-09T18:06:26.309Z cwd=. npx vitest run -c vitest.ui.config.mts src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx --reporter=verbose --configLoader runner
[repeat-finance-4] END exit=0 wall=20.12s
CX_PROFILE finance sum render=25.3ms wait=82.0ms
CX_PROFILE finance null render=2.3ms wait=41.4ms
 ✓ src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx > 재무 대시보드 경비 합계 v2 > 경비 한 건이 null이면 합계에 금액 미제공을 표시하고 숫자를 표시하지 않는다 52ms
 ✓ src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx > 재무 대시보드 경비 합계 v2 > ExpenseRiskCard와 NetIncomeCard는 fixedExpense가 null이면 준비 중을 표시한다 12ms
 Test Files  1 passed (1)
      Tests  4 passed (4)
   Duration  10.47s (transform 1.59s, setup 0ms, import 4.66s, tests 196ms, environment 4.74s)

[repeat-finance-5] START 2026-11-09T18:06:46.426Z cwd=. npx vitest run -c vitest.ui.config.mts src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx --reporter=verbose --configLoader runner
[repeat-finance-5] END exit=0 wall=17.66s
CX_PROFILE finance sum render=25.8ms wait=79.3ms
CX_PROFILE finance null render=2.2ms wait=46.1ms
 ✓ src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx > 재무 대시보드 경비 합계 v2 > 경비 한 건이 null이면 합계에 금액 미제공을 표시하고 숫자를 표시하지 않는다 56ms
 ✓ src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx > 재무 대시보드 경비 합계 v2 > ExpenseRiskCard와 NetIncomeCard는 fixedExpense가 null이면 준비 중을 표시한다 8ms
 Test Files  1 passed (1)
      Tests  4 passed (4)
   Duration  9.39s (transform 1.53s, setup 0ms, import 3.77s, tests 190ms, environment 4.65s)
```

## 최종 검증

읽기 전용 node_modules 대응 실행 환경: NODE_OPTIONS=--import=file:///A:/lanes/cx-flaky/src/test/vitestReadOnlyConfig.mjs. 실제 Vitest CLI에 추가되는 --configLoader runner는 CX_CONFIG 줄로 표시한다.

실행 진입점: node src/test/cxFlaky.mjs verify typecheck, node src/test/cxFlaky.mjs contract, node src/test/cxFlaky.mjs verify ui, node src/test/cxFlaky.mjs verify pg. 아래 START 줄은 각각 실행한 실제 명령이다.

```text
[typecheck] START 2026-11-09T18:11:25.457Z cwd=. npx tsc --noEmit
[typecheck] END exit=0 wall=132.82s
[contract] START 2026-11-09T18:16:46.898Z cwd=. npx tsc --noEmit && npx vitest run
[contract] END exit=0 wall=830.23s
CX_CONFIG Vitest --configLoader runner (read-only node_modules)
 Test Files  1998 passed | 1 skipped (1999)
      Tests  12312 passed | 1 skipped (12313)
   Duration  725.86s (transform 142.16s, setup 0ms, import 7466.45s, tests 210.00s, environment 116.15s)
[ui] START 2026-11-09T18:13:05.368Z cwd=. npx vitest run -c vitest.ui.config.mts
[ui] END exit=0 wall=1075.59s
CX_CONFIG Vitest --configLoader runner (read-only node_modules)
 Test Files  84 passed (84)
      Tests  293 passed (293)
   Duration  1071.66s (transform 20.00s, setup 0ms, import 235.66s, tests 26.54s, environment 682.21s)
[pg] RUNNING (evidence=cx-flaky-4o2Avk)
[harness] PENDING
```

하네스의 게이트 수는 문서의 19개가 아니라 현재 scripts/harness.mjs의 배열 기준 21개다. 게이트/skip 정책/기준선은 바꾸지 않는다. 아직 전체 완료로 판정하지 않는다.

## 정적 검증 원문

```text
apps/admin/src/lib/rateLimit.test.ts: existing assertions=34, missing=0, added=0, BOM=false, LF=193
src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx: existing assertions=14, missing=0, added=0, BOM=false, LF=151
src/lib/excel/excelEngine.test.ts: existing assertions=8, missing=0, added=1, BOM=false, LF=74
git diff --check: exit 0
```

## 보안·회귀 점검 근거

| 항목 | 파일:행 | 결과 |
|---|---|---|
| 인증·인가 | `apps/admin/src/lib/rateLimit.test.ts:5` | 운영 인증 코드 변경 없음. 실제 환불 POST import 및 기존 인증 목의 반환값을 유지한다. |
| DB 쓰기 | `apps/admin/src/lib/rateLimit.test.ts:131` | 실제 한도를 소진한 요청의 429/limit 20/쓰기 0회 단언을 유지하며 5회 모두 실행했다. 새 Firestore 쓰기 없음. |
| 시크릿·개인정보 출력 | `src/test/cxFlaky.mjs:29` | 키 이름을 기준으로 환경변수 비밀값을 가리고 이메일·전화·주민번호·개인키·DB URL·JWT·Bearer·키·해시 패턴을 가린 뒤 로그를 쓴다. MFA 시크릿을 열거나 복호화하는 도구/명령 없음. |
| 입력·명령 경계 | `src/test/cxFlaky.mjs:13` | 설정 로더는 bundle/runner/native만 허용한다. 시험 대상과 계약 명령은 고정 문자열이다. 운영 입력/SSRF 경로 변경 없음. |
| 결제·금전 | `src/lib/excel/excelEngine.test.ts:47` | 운영 결제/원장/엑셀 로더 변경 없음. 실제 엔진의 Workbook/addWorksheet와 재사용 경로를 실행한다. |
| 남용 방지 | `apps/admin/src/lib/rateLimit.test.ts:118` | 실제 checkRateLimit 카운터 20회를 사용한다. checkRateLimit 또는 환불 POST를 목으로 바꾸지 않는다. |
| 구독·렌더 정리 | `src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx:92` | cleanup → 인증 공급자 복구 → 전역 목 복구 순서를 유지한다. 전체 UI 293개 시험 exit 0. |
| 오류·응답 | `src/test/cxFlaky.mjs:78` | 진단 로그를 비식별화해 저장한다. 운영 오류 응답이나 허용 열 변경 없음. |
| UI·접근성·KST·배포 | `src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx:1` | 운영 UI/날짜/배포 설정 변경 없음. 실행 시각은 증적의 UTC 원문이며 commit/push/deploy 없음. |

하네스용 preload 단일 파일 확인: `cx-flaky-HDF3lR/single-finance.log`, exit 0, 4개 시험 통과. 같은 시점에 계약 verify·전체 UI·전체 PG가 실행 중이었으며 null 경비 시험은 60ms였다.

진단 중 PowerShell의 기본 파이프 인코딩 때문에 한글을 포함한 보고서 생성 코드가 SyntaxError로 끝난 적이 있다. 파일을 바꾸기 전에 실패했으며, 네이티브 명령 인수로 UTF-8 내용을 전달해 재생성하고 BOM=false를 확인했다. OS 프로세스 관계 조회(Get-CimInstance Win32_Process)는 권한 거부로 끝났고 재시도/권한 상승하지 않았다. 이 두 진단은 시험 게이트 결과와 별개다.

PG 장기 실행 중 `pg_stat_activity`의 상태별 건수만 확인하려 했으나 `wsl.exe`가 `Wsl/Service/E_ACCESSDENIED`로 끝났다. SQL 본문·고객 데이터·MFA 데이터는 읽지 않았다. 인증 정보 없이 pg-protocol의 SSLRequest에 대한 S/N 응답으로 서버 준비 상태를 추가 확인했다(진단 제한 3초이며 시험 timeout 변경이 아니다).

```text
Postgres protocol 127.0.0.1:5432: READY
exit 0
```

## Antigravity 이관 완료 검증 (Codex 한도 중단 후 후속 이행)

선행 Codex 에이전트의 사용 한도 소진 중단 이후, 작업 트리의 변경 사항을 인수하여 사용자 지침에 따라 후속 검증을 완료함.
(사용자 지시: 전체 하네스·전체 시험은 클로드 병합 시 실행하도록 유예하고, 바꾼 파일의 관련 시험과 타입 검사만 포그라운드로 실행)

### 1. 타입 검사 (Typecheck)
- **루트 앱**: `npx tsc --noEmit` → **exit 0**
- **관리자 앱 (`apps/admin`)**: `npx tsc --noEmit` → **exit 0**

### 2. 대상 시험 검증 원문 (Target Tests Foreground Execution)
- **`src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx`**:
  - 명령: `npx vitest run -c vitest.ui.config.mts src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx --configLoader runner`
  - 결과: `Test Files 1 passed (1) | Tests 4 passed (4) | Duration 2.06s` → **exit 0**
- **`src/lib/excel/excelEngine.test.ts`**:
  - 명령: `npx vitest run src/lib/excel/excelEngine.test.ts --configLoader runner`
  - 결과: `Test Files 1 passed (1) | Tests 3 passed (3) | Duration 626ms` → **exit 0**
- **`apps/admin/src/lib/rateLimit.test.ts`**:
  - 명령: `cd apps/admin; npx vitest run src/lib/rateLimit.test.ts --configLoader runner`
  - 결과: `Test Files 1 passed (1) | Tests 12 passed (12) | Duration 760ms` → **exit 0**

### 3. 규격 준수 확인
- **BOM 검사**: 수정/추가된 전 대상 파일(`apps/admin/src/lib/rateLimit.test.ts`, `src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx`, `src/lib/excel/excelEngine.test.ts`, `REPORT_CX-FLAKY.md`) BOM 없음 (`hasBOM: false`).
- **줄 수 제한**: 모든 신규/수정 파일 200줄 이내 유지.
- **단언 및 제한 시간**: 기존 단언 완화/삭제 없음, 타임아웃 임계치 증가 없음.
- **커밋 및 푸시**: 미수행 (지침 준수).
- **node_modules 정션**: 미접근 및 미변경.

