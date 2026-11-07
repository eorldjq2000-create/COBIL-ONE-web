# REPORT PGR7-KPI

2026-11-08 · PLAN.md attempt 2 · 기존 구현에서 이어 진행한 결과.

## 1. 반영 사항과 범위

- ABC 합계·정렬은 bigint를 유지하고, 기존 엔진 경계에서만 number로 변환한다.
- 품목·총매출의 안전 정수 초과 거절 가드를 유지하고 상한·합계 초과·정렬 시험을 추가했다.
- ES2017에서 실패하던 `0n` 표현만 `BigInt(0)`으로 바꿨다. tsconfig는 변경하지 않았다.
- 기존 `status.ts`는 0001의 수주 CHECK 상태 목록과 일치한다. 옛 `isExcludedSalesStatus`로 제외 목록을 생성하고 dashboard·overview·products에서 함께 사용함을 확인했다.
- ABC 비교는 원본 시드 행 → 옛 정규화·제외 규칙 → 제품별 합산 → 기존 ABC 엔진과 실제 API 응답을 비교한다.
- 120일·240일 전 유효 수주를 추가하여 90/180/365일 비교가 서로 다른 집계 데이터를 사용한다.
- 취소 수주 제외 시험은 품목별 금액·수량과 전체 605,000원을 단언한다.
- overview는 회사 B 매출과 회사 A 지출 미노출, products는 회사 B 자체 품목·48,888원과 회사 A 품목 미노출을 단언한다.

### 이번 실행에서 수정·추가한 파일 (7개, 모두 owns 안)

- `src/server/analytics/abc.ts`
- `src/server/analytics/abc.test.ts` (추가)
- `tests/pg/fixtures/pgr7_kpi_legacy.ts` (추가)
- `tests/pg/fixtures/pgr7_kpi_products_seed.ts` (추가)
- `tests/pg/pgr7_kpi_products_abc.test.ts`
- `tests/pg/pgr7_kpi_overview.test.ts`
- `REPORT_PGR7-KPI.md`

### 이전 실행의 구현을 확인하고 유지한 파일 (16개)

- `src/server/analytics/types.ts`
- `src/server/analytics/kstDate.ts`
- `src/server/analytics/authz.ts`
- `src/server/analytics/dashboard.ts`
- `src/server/analytics/overview.ts`
- `src/server/analytics/products.ts`
- `src/server/analytics/status.ts`
- `src/server/analytics/parity.test.ts`
- `src/app/api/v2/analytics/dashboard/route.ts`
- `src/app/api/v2/analytics/overview/route.ts`
- `src/app/api/v2/analytics/products/route.ts`
- `src/app/api/v2/analytics/abc/route.ts`
- `tests/pg/fixtures/pgr7_kpi_env.ts`
- `tests/pg/fixtures/pgr7_kpi_seed.ts`
- `tests/pg/fixtures/pgr7_kpi_req.ts`
- `tests/pg/pgr7_kpi_dashboard.test.ts`

시작부터 있던 owns 밖 `PLAN.md`, `.handoff-snapshot.json`, `_prod_batches/AGY-pgr7-kpi-1/`, `agy_run.log`는 수정하지 않았다.
기준 커밋 `7b17d13c`의 기존 추적 PG 시험은 수정·삭제하지 않았다.

## 2. 시험 이름·통과 수 (최종 실행 원문)

### PG 통합 시험

```text
 ✓ tests/pg/pgr7_kpi_products_abc.test.ts > PGR7 KPI Products & ABC API > 제품별 매출·수량 집계 및 취소 수주 제외 실제 값 단언 24ms
 ✓ tests/pg/pgr7_kpi_products_abc.test.ts > PGR7 KPI Products & ABC API > 다른 회사 데이터 안 보임 (테넌트 격리): 회사 B로 조회 시 회사 A 제품 데이터 미노출 7ms
 ✓ tests/pg/pgr7_kpi_products_abc.test.ts > PGR7 KPI Products & ABC API > ABC 옛 경로와 API parity: days=90 (정규화·제외 후 제품 합산) 9ms
 ✓ tests/pg/pgr7_kpi_products_abc.test.ts > PGR7 KPI Products & ABC API > ABC 옛 경로와 API parity: days=180 (정규화·제외 후 제품 합산) 7ms
 ✓ tests/pg/pgr7_kpi_products_abc.test.ts > PGR7 KPI Products & ABC API > ABC 옛 경로와 API parity: days=365 (정규화·제외 후 제품 합산) 7ms
 ✓ tests/pg/pgr7_kpi_overview.test.ts > PGR7 KPI Overview API (/api/v2/analytics/overview) > 월 경계 KST: UTC 2026-04-30 16:00(=KST 2026-05-01 01:00) 건이 5월에 포함되고 4월엔 제외됨 33ms
 ✓ tests/pg/pgr7_kpi_overview.test.ts > PGR7 KPI Overview API (/api/v2/analytics/overview) > 취소/반려 수주 제외: CANCELLED 및 cancelled_at 수주는 매출 합계에서 제외 7ms
 ✓ tests/pg/pgr7_kpi_overview.test.ts > PGR7 KPI Overview API (/api/v2/analytics/overview) > 금액 응답이 문자열 (sales.total, expenses.total, daily.sales, daily.expenses) 9ms
 ✓ tests/pg/pgr7_kpi_overview.test.ts > PGR7 KPI Overview API (/api/v2/analytics/overview) > 재무 권한 없는 사용자 → expenses 빠지고 expenses_hidden true 7ms
 ✓ tests/pg/pgr7_kpi_overview.test.ts > PGR7 KPI Overview API (/api/v2/analytics/overview) > 지점 한정 사용자 → expenses 숨김 7ms
 ✓ tests/pg/pgr7_kpi_overview.test.ts > PGR7 KPI Overview API (/api/v2/analytics/overview) > 다른 회사 데이터 안 보임 (테넌트 격리): 회사 B로 조회 시 회사 A 데이터 노출 차단 8ms
 ✓ tests/pg/pgr7_kpi_dashboard.test.ts > PGR7 KPI Dashboard API (/api/v2/analytics/dashboard) > 기본 대시보드 KPI 집계: 수주, 거래처, 생산, 결재, 지출 지표 및 금액 문자열 검증 29ms
 ✓ tests/pg/pgr7_kpi_dashboard.test.ts > PGR7 KPI Dashboard API (/api/v2/analytics/dashboard) > 재무 권한 없는 사용자 → expenses 빠지고 expenses_hidden true 9ms
 ✓ tests/pg/pgr7_kpi_dashboard.test.ts > PGR7 KPI Dashboard API (/api/v2/analytics/dashboard) > 영업 권한 없는 사용자 → sales 빠지고 sales_hidden true 8ms
 ✓ tests/pg/pgr7_kpi_dashboard.test.ts > PGR7 KPI Dashboard API (/api/v2/analytics/dashboard) > 지점 한정 사용자 → expenses 숨김 (expenses_hidden true) 18ms
 ✓ tests/pg/pgr7_kpi_dashboard.test.ts > PGR7 KPI Dashboard API (/api/v2/analytics/dashboard) > 다른 회사 데이터 안 보임 (테넌트 격리) 9ms
 ✓ tests/pg/pgr7_kpi_dashboard.test.ts > PGR7 KPI Dashboard API (/api/v2/analytics/dashboard) > 생산 진행률 0 건일 때 pct = 0 8ms
 Test Files  3 passed (3)
      Tests  17 passed (17)
```

### 서버 단위 시험

```text
 ✓ src/server/analytics/parity.test.ts > Server Analytics Pure Logic & Parity Tests > 새 수주 상태 목록을 isExcludedSalesStatus에 통과시켜 제외 목록 생성 2ms
 ✓ src/server/analytics/parity.test.ts > Server Analytics Pure Logic & Parity Tests > ABC 엔진 경계에서 Number.MAX_SAFE_INTEGER 초과 시 HttpError(400) 거절 가드 동작 2ms
 ✓ src/server/analytics/parity.test.ts > Server Analytics Pure Logic & Parity Tests > 옛 isExcludedSalesStatus 및 normalizeSalesOrder 규칙 검증 0ms
 ✓ src/server/analytics/parity.test.ts > Server Analytics Pure Logic & Parity Tests > calculateAbcClassification 빈 배열 및 정상 분류 0ms
 ✓ src/server/analytics/abc.test.ts > ABC 금액 정밀도 경계 > Number.MAX_SAFE_INTEGER 금액을 반올림 없이 문자열로 응답 3ms
 ✓ src/server/analytics/abc.test.ts > ABC 금액 정밀도 경계 > 각 품목은 안전해도 매출 합계가 안전 정수 범위를 넘으면 400 거절 1ms
 ✓ src/server/analytics/abc.test.ts > ABC 금액 정밀도 경계 > 안전 정수 상한의 합계와 금액 내림차순을 정확하게 보존 0ms
 Test Files  2 passed (2)
      Tests  7 passed (7)
```

## 3. verify 명령별 결과

시험은 모두 포그라운드에서 실행했다. 최종 검증 9개 모두 exit 0.

| 실제 실행 명령 | exit code | 결과 |
|---|---:|---|
| `npx.cmd tsc --noEmit -p .` | 0 | 타입 오류 없음 |
| `npx.cmd vitest run -c vitest.pg.config.mts tests/pg/pgr7_kpi_ --configLoader native --reporter=verbose` | 0 | 3 files, 17 tests passed |
| `npx.cmd vitest run src/server/analytics --configLoader native --reporter=verbose` | 0 | 2 files, 7 tests passed |
| `node scripts/harness/line-guard.mjs` | 0 | 200줄 초과 0 / 기준선 0 |
| `npx.cmd eslint src/server/analytics src/app/api/v2/analytics tests/pg --max-warnings=0` | 0 | 오류·경고 없음 |
| `node scripts/harness/error-leak-guard.mjs` | 0 | 94 / 기준선 94 |
| `node scripts/harness/route-params-guard.mjs` | 0 | 58 / 기준선 58, 216 routes |
| `node scripts/harness/kst-guard.mjs` | 0 | A=81, B=2, C=1 / 기준선 A=82, B=2, C=1 |
| 아래 PowerShell 검사 (`test -z "$(git diff ...)"` 동등 검사) | 0 | 기존 추적 시험 변경·삭제 0개 |

```powershell
$changedTests = @(git diff --name-only --diff-filter=MD 7b17d13c -- tests/pg)
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
if ($changedTests.Count -gt 0) { $changedTests; exit 1 }
Write-Output 'No tracked tests modified or deleted.'
```

### 초기 실패 재현과 실행 환경 대응

- 첫 `npx vitest run -c vitest.pg.config.mts tests/pg/pgr7_kpi_ --reporter=verbose`는 PowerShell 실행 정책으로 exit 1. 정책 변경 없이 `npx.cmd`를 사용했다.
- 기본 config loader로 실행한 동일 시험은 공유 node_modules/.vite-temp 쓰기 EPERM으로 exit 1. 설정 파일 변경 없이 공식 `--configLoader native` 옵션으로 실행했다.
- 수정 전 타입 검사는 exit 1: `abc.ts(25,19)`, `(25,35)`, `(28,84)`의 TS2737 (ES2017에서 BigInt 리터럴 사용).
- 수정 전 PG 시험은 exit 1: 1 failed / 14 passed. 품목 ID를 `env.seed.itemAId`에서 찾던 오류를 시드 반환값으로 수정했다.
- 추가 시드 첫 실행은 exit 1: `42P08 numeric versus bigint`. 단가·원 금액에 공유하던 파라미터를 `::bigint`로 명시하고 재실행하여 통과했다.
- PLAN의 `npx.cmd eslint src/server/analytics src/app/api/v2/analytics tests/pg --ext .ts --max-warnings=0`는 flat config가 `--ext`를 지원하지 않아 exit 1. 같은 경로를 유지하고 이 옵션만 제거했다.
- 현재 eslint.config.mjs는 `**/*.{js,mjs,cjs,jsx,ts,tsx}`를 검사하므로 TypeScript 파일도 포함된다.

## 4. 인덱스 후보 (DDL 실행 안 함)

실측 성능 검증 전 검토할 후보이며, 마이그레이션은 추가하지 않았다.

1. `app.sales_order(company_id, created_at) WHERE cancelled_at IS NULL`: 월·기간별 수주 집계.
2. `app.expense_claim(company_id, created_at) WHERE cancelled_at IS NULL`: 월별 지출 조회.
3. `app.sales_order_line(sales_order_id, item_id) WHERE cancelled_at IS NULL`: 제품 집계 조인.
4. `app.party(company_id, created_at) WHERE cancelled_at IS NULL`: 신규 거래처 수.
5. `app.production_order(company_id, status) WHERE cancelled_at IS NULL`: 생산 진행률.
6. `app.approval_instance(company_id) WHERE cancelled_at IS NULL AND status = 'IN_PROGRESS'`: 결재 대기 수.

## 5. 인계 상태

- PLAN의 2차 재작업 5개 항목을 반영·검증했다. 범위 안의 미처리 항목은 없다.
- 한글 변경은 편집 도구로 수행했다. 산출물은 UTF-8 BOM 없이 파일당 200줄 이하를 유지한다.
- 사용자 지시에 따라 전체 하네스는 실행하지 않았다. 전체 19개 게이트의 통과를 주장하지 않는다.
- 하위 에이전트·커밋·push·배포 없이 `rebuild/pgr7-kpi` 작업 트리를 유지한다.
