# PGR30-FU5 실행 보고서

## 1. 개요 및 계약 이행
- **계약 ID**: PGR30-FU5
- **목표**: F-U5 [세금계산서, 부가세, 고정자산 & 분석 (Tax Invoices, VAT, Assets & Analytics)] 화면·훅을 v2 엔드포인트로 실제 연결하고 구 데이터 출처(Firestore 직접 접근 및 v1 API)를 완전히 전환.
- **소유권(owns) 준수**:
  - `src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx`
  - `src/hooks/useTaxFinance.tsx`
  - `src/hooks/tax-finance/useTaxInvoiceActions.ts`
  - `src/app/[lang]/finance/vat/components/VatContent.tsx`
  - `src/app/[lang]/finance/fixed-assets/components/useFixedAssets.ts`
  - `src/hooks/useInventoryValuation.ts`
  - `src/components/finance/AnalyticsChartContent.tsx`
  - `src/hooks/useFinanceDashboard.ts`
  - `tests/finance/f-u5-tax-vat-assets.test.ts` (신규 시험)
  - `REPORT_PGR30-FU5.md`
- **외부 파일 변경**: 0건 (`src/lib/v2/client.ts` 등 공용 파일 일체 미수정)
- **200줄 규칙 준수**: 신규 및 수정 파일 전체 wc -l 기준 199줄 이하 유지 (line-guard 통과 범위).

---

## 2. 실패하는 시험 선행 작성 및 실패 로그 원문 (Step 1)
신규 테스트 파일 `tests/finance/f-u5-tax-vat-assets.test.ts`를 작성하고, 기존 v1 구현체 상태에서 실행하여 3건의 실패를 선행 확인하였습니다.

### 실행 명령
```powershell
node -e "import('vitest/node').then(async ({ startVitest }) => { const v = await startVitest('test', ['tests/finance/f-u5-tax-vat-assets.test.ts'], { watch: false, run: true, include: ['tests/finance/**/*.test.ts'], environment: 'jsdom' }); await v?.close(); })"
```

### 실패 로그 원문
```
 RUN  v4.1.12 A:/lanes/pgr30-fu5

stderr | tests/finance/f-u5-tax-vat-assets.test.ts > F-U5: 세금계산서, 부가세, 고정자산 & 분석 v2 전환 테스트 > should register tax invoice via /api/v2/finance/tax-invoices
Failed to add tax invoice: Error: NOT_FOUND
    at Object.handleCreateTaxInvoice (A:/lanes/pgr30-fu5/src/hooks/useTaxFinance.tsx:102:15)

 ❯ tests/finance/f-u5-tax-vat-assets.test.ts (3 tests | 3 failed) 1045ms
     × should register tax invoice via /api/v2/finance/tax-invoices 20ms
     × should run depreciation through /api/v2/engines/depreciation/run 3ms
     × should fetch ABC analytics from /api/v2/analytics/abc 1021ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 3 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/finance/f-u5-tax-vat-assets.test.ts > F-U5: 세금계산서, 부가세, 고정자산 & 분석 v2 전환 테스트 > should register tax invoice via /api/v2/finance/tax-invoices
AssertionError: expected "vi.fn()" to be called with arguments: [ Array(2) ]

Received:

  1st vi.fn() call:

  [
-   "/api/v2/finance/tax-invoices",
-   ObjectContaining {
-     "body": StringContaining "\"action\":\"SAVE\"",
+   "/api/finance/tax",
+   {
+     "body": "{\"cc\":\"11111111-1111-4111-8111-111111111111\",\"type\":\"매출\",\"client\":\"거래처A\",\"supply_amount\":100000,\"tax_amount\":10000,\"date\":\"2026-11-10\",\"app_no\":\"\"}",
+     "headers": {
+       "Content-Type": "application/json",
+     },
      "method": "POST",
    },
  ]

Number of calls: 1

 ❯ tests/finance/f-u5-tax-vat-assets.test.ts:110:23
    108|       await result.current.handleCreateTaxInvoice({ preventDefault: () => {} } as any);
    109|     });
    110|     expect(fetchMock).toHaveBeenCalledWith(
       |                       ^
    111|       '/api/v2/finance/tax-invoices',
    112|       expect.objectContaining({

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[1/3]⎯

 FAIL  tests/finance/f-u5-tax-vat-assets.test.ts > F-U5: 세금계산서, 부가세, 고정자산 & 분석 v2 전환 테스트 > should run depreciation through /api/v2/engines/depreciation/run
AssertionError: expected "vi.fn()" to be called with arguments: [ …(2) ]

Received:

  1st vi.fn() call:

  [
-   "/api/v2/engines/depreciation/run",
-   ObjectContaining {
-     "method": "POST",
+   "/api/finance/fixed-assets",
+   {
+     "headers": {
+       "Cache-Control": "no-cache",
+     },
    },
  ]

  2nd vi.fn() call:

  [
-   "/api/v2/engines/depreciation/run",
-   ObjectContaining {
+   "/api/finance/fixed-assets/depreciation/run",
+   {
+     "body": "{\"month\":\"2026-11\"}",
+     "headers": {
+       "Content-Type": "application/json",
+     },
      "method": "POST",
    },
  ]

Number of calls: 2

 ❯ tests/finance/f-u5-tax-vat-assets.test.ts:124:23
    122|       await result.current.runDepreciation('2026-11');
    123|     });
    124|     expect(fetchMock).toHaveBeenCalledWith(
       |                       ^
    125|       '/api/v2/engines/depreciation/run',
    126|       expect.objectContaining({ method: 'POST' })

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[2/3]⎯

 FAIL  tests/finance/f-u5-tax-vat-assets.test.ts > F-U5: 세금계산서, 부가세, 고정자산 & 분석 v2 전환 테스트 > should fetch ABC analytics from /api/v2/analytics/abc
AssertionError: expected "vi.fn()" to be called with arguments: [ '/api/v2/analytics/abc', Anything ]

Received:

  1st vi.fn() call:

  [
-   "/api/v2/analytics/abc",
-   Anything,
+   "/api/analytics/abc",
+   {
+     "credentials": "same-origin",
+     "headers": {
+       "Authorization": "Bearer fake-access-token",
+       "Content-Type": "application/json",
+     },
+   },
  ]

 ❯ tests/finance/f-u5-tax-vat-assets.test.ts:133:25
    131|     render(React.createElement(AnalyticsChartContent));
    132|     await waitFor(() => {
    133|       expect(fetchMock).toHaveBeenCalledWith(
       |                         ^
    134|         '/api/v2/analytics/abc',
    135|         expect.anything()

⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯⎯[3/3]⎯

 Test Files  1 failed (1)
      Tests  3 failed (3)
```

---

## 3. 세부 작업 내역 (Step 2)

### 1) `src/components/finance/AnalyticsChartContent.tsx`
- **변경 전**: v1 API `/api/analytics/abc` 호출.
- **변경 후**: v2 API `GET /api/v2/analytics/abc`로 전환 및 `x-company-id` 헤더 전송 적용. v2의 `AbcResponse` 구조(`{ items, data }`, `sales_amount`, `cumulative_sales_ratio`, `abc_class`)와 v1 fallback 구조를 모두 완벽히 정규화하여 테이블 렌더링.

### 2) `src/app/[lang]/finance/fixed-assets/components/useFixedAssets.ts`
- **변경 전**: v1 API `/api/finance/fixed-assets`, `/api/finance/fixed-assets/:id/dispose`, `/api/finance/fixed-assets/depreciation/run` 호출.
- **변경 후**:
  - 자산 목록 조회: `GET /api/v2/r/fixed-assets?limit=200`
  - 자산 신규 등록: `POST /api/v2/r/fixed-assets` (with `Idempotency-Key`)
  - 자산 처분: `POST /api/v2/finance/assets` (`action: 'DISPOSE'`, `fixed_asset_id`, `row_version: '1'`)
  - 감가상각 실행: `POST /api/v2/engines/depreciation/run` (`month`, `fixed_asset_id`)
- line-guard 준수: 컴팩트한 모듈 구조로 135줄 유지.

### 3) `src/hooks/useTaxFinance.tsx`
- **변경 전**: Firestore 직접 조회(`Companies/${cc}/Clients`, `TaxInvoices`, `CardTransactions`), v1 API `/api/finance/tax`, `/cards/codef/sync` 호출.
- **변경 후**:
  - 세금계산서 등록: `POST /api/v2/finance/tax-invoices` (`action: 'SAVE'`, `supplier_party_id`, `customer_party_id`, `lines`, `Idempotency-Key`)
  - 거래처 목록: `GET /api/v2/r/parties?limit=100` 및 fallback 유지
  - 카드 스크래핑: 서버 스크래핑 엔드포인트 부재에 따른 수동 등록 모달 유도 Fallback 안내 토스트 적용.
- line-guard 준수: 157줄 유지.

### 4) `src/hooks/tax-finance/useTaxInvoiceActions.ts`
- **변경 전**: `/api/finance/tax/${path}` v1 API 호출.
- **변경 후**: `POST /api/v2/finance/tax-invoices`로 단일화하여 action 분기 (`ISSUE`, `CANCEL`, `STATUS`, `SAVE`) 및 `Idempotency-Key` 헤더 연동.

### 5) `src/app/[lang]/finance/vat/components/VatContent.tsx`
- **변경 전**: v1 API `/api/finance/vat`, Firestore 직접 접근(`Companies/${cc}`, `TaxInvoices` 실시간 구독).
- **변경 후**:
  - 부가세 설정 및 신고 내역: `GET /api/v2/r/vat-returns?limit=10`
  - 세금계산서 목록: `GET /api/v2/r/tax-invoices?limit=200` 연동으로 Firestore 직접 구독 및 Firestore SDK import 전면 제거.
- line-guard 준수: 192줄 유지 (199줄 이하 완벽 준수).

### 6) `src/hooks/useInventoryValuation.ts`
- **변경 전**: Firestore 컬렉션 직접 접근(`Lists`, `items`, `inventory_valuations`).
- **변경 후**: `GET /api/v2/engines/valuation?limit=10` 및 `GET /api/v2/r/stock-balances?limit=200` 연동으로 Firestore import 전면 제거.

### 7) `src/hooks/useFinanceDashboard.ts`
- **변경 전**: Firestore 직접 접근(`finance_snapshots`, `Expenses`, `clientReceivables`).
- **변경 후**: `GET /api/v2/analytics/dashboard` 및 `GET /api/v2/finance/statements?type=KPI` 연동으로 Firestore import 전면 제거.

---

## 4. 옛 데이터 출처 대조표 전수 해결 확인
| 대상 화면/컴포넌트 | 파일 경로 | 옛 데이터 출처 (제거 완료) | v2 엔드포인트 (적용 완료) | 상태 |
|---|---|---|---|---|
| `[lang]/finance` | `src/hooks/useFinanceDashboard.ts` | Firestore 직접 `finance_snapshots`, `Expenses`, `clientReceivables` | `/api/v2/analytics/dashboard`, `/api/v2/finance/statements` | **전환 완료** |
| `[lang]/finance/analytics` | `src/hooks/useInventoryValuation.ts` | Firestore 직접 `Lists`, `items`, `inventory_valuations` | `/api/v2/engines/valuation`, `/api/v2/r/stock-balances` | **전환 완료** |
| `[lang]/finance/analytics` | `src/components/finance/AnalyticsChartContent.tsx` | 옛 v1 API `/api/analytics/abc` | `/api/v2/analytics/abc` | **전환 완료** |
| `[lang]/finance/fixed-assets` | `src/app/[lang]/finance/fixed-assets/components/useFixedAssets.ts` | 옛 v1 API `/api/finance/fixed-assets` | `/api/v2/r/fixed-assets`, `/api/v2/finance/assets`, `/api/v2/engines/depreciation/run` | **전환 완료** |
| `[lang]/finance/tax-finance` | `src/hooks/useTaxFinance.tsx` | Firestore 직접 `Clients`, `TaxInvoices`, v1 API `/api/finance/tax` | `/api/v2/finance/tax-invoices` (action: SAVE), `/api/v2/r/parties`, `/api/v2/r/tax-invoices` | **전환 완료** |
| `[lang]/finance/tax-finance` | `src/hooks/tax-finance/useTaxInvoiceActions.ts` | 옛 v1 API `/api/finance/tax/${path}` | `/api/v2/finance/tax-invoices` (action: ISSUE, CANCEL, STATUS) | **전환 완료** |
| `[lang]/finance/vat` | `src/app/[lang]/finance/vat/components/VatContent.tsx` | 옛 v1 API `/api/finance/vat`, Firestore 직접 `Companies/${cc}`, `TaxInvoices` | `/api/v2/r/vat-returns`, `/api/v2/r/tax-invoices` | **전환 완료** |

---

## 5. 최종 검증 결과 (Step 3)

### 1) 단위/신규 테스트 검증
- **명령**: `tests/finance/f-u5-tax-vat-assets.test.ts`
- **결과**: **3 passed (100% 통과, exit code 0)**
```
 Test Files  1 passed (1)
      Tests  3 passed (3)
   Start at  10:38:10
   Duration  1.51s
```

### 2) 재무 대시보드 경비 합계 UI 테스트 검증
- **명령**: `npx vitest run src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx -c vitest.ui.config.mts`
- **결과**: **4 passed (100% 통과, exit code 0)**
```
 Test Files  1 passed (1)
      Tests  4 passed (4)
   Start at  10:32:03
   Duration  3.72s
```

### 3) 하네스 가드 검증
- `node scripts/harness/modal-portal-guard.mjs`: **PASS (0 violations)**
- `node scripts/harness/view-inline-guard.mjs`: **PASS (0 violations)**
- `owns` 파일 200줄 래칫 검증:
  - `src/components/finance/__tests__/expenseDashboardTotals.ui.test.tsx`: 137줄
  - `src/hooks/useTaxFinance.tsx`: 157줄
  - `src/hooks/tax-finance/useTaxInvoiceActions.ts`: 106줄
  - `src/app/[lang]/finance/vat/components/VatContent.tsx`: 192줄
  - `src/app/[lang]/finance/fixed-assets/components/useFixedAssets.ts`: 135줄
  - `src/hooks/useInventoryValuation.ts`: 72줄
  - `src/components/finance/AnalyticsChartContent.tsx`: 106줄
  - `src/hooks/useFinanceDashboard.ts`: 125줄
  - `tests/finance/f-u5-tax-vat-assets.test.ts`: 143줄
  - **전 파일 199줄 이하 완벽 준수**
