# REPORT PGR10-K2 — 화면 연결 2차(영업·SCM)

## 1. 화면·컴포넌트별 결과

| 화면 / 컴포넌트 | 결과 | 설명 |
|---|---|---|
| `scm` (대시보드) (`src/app/[lang]/scm`) | 옮김 | `v2List`로 shipments, sales-returns, quality-claims 조회 및 `useV2Realtime` 연동 완료. UI 시험 통과. |
| `orders/estimates` (`src/app/[lang]/orders/estimates`) | 옮김 | `sales-quotations`, `parties`, `items`, `sales-quotation-lines` v2 목록/상세 조회 및 실시간 구독 연동 완료. UI 시험 통과. |
| `orders/estimates/new` (`src/app/[lang]/orders/estimates/new`) | 옮김 | `useQuotationDraft`를 통한 v2 `sales-quotations` 및 `sales-quotation-lines` 등록(Idempotency-Key 전송) 연동 완료. UI 시험 통과. |
| `orders/quotations` (`src/app/[lang]/orders/quotations`) | 옮김 | v2 견적서 조회, 인쇄 모달, 계약 기본정보 등록 모달 연동 완료. UI 시험 통과. |
| `orders/sales-contracts` (`src/app/[lang]/orders/sales-contracts`) | 옮김 | v2 `sales-contracts` 및 `parties` 목록/상세 조회, `useV2Realtime` 연동 완료. UI 시험 통과. |
| `src/components/sales/contracts/ContractList.tsx` | 옮김 | v2 계약 데이터 및 거래처 이름(parties.legal_name) 렌더링. 미제공 열(남은 일수, 서명일자) "준비 중" 처리. |
| `src/components/sales/contracts/ContractDetail.tsx` | 옮김 | v2 `sales-contracts` 상세 단건 및 거래처 조회 연동. 미제공 열 "준비 중" 처리. |
| `src/components/sales/contracts/ConvertToContractModal.tsx` | 옮김 | v2 `sales-contracts` 기본정보 등록(Idempotency-Key, party_id, quotation_id, starts_on, ends_on) 연동 완료. |
| `src/components/sales/contracts/ContractSignedField.tsx` | 부분/준비 중 | v2 `sales-contracts`에 `signed_on` 열이 없어 비활성화 및 준비 중 안내. |
| `src/components/sales/contracts/TerminateDialog.tsx` | 부분/준비 중 | v2 `sales-contracts`에 해지 액션이 없어 비활성화 및 준비 중 안내. |
| `src/components/sales/contracts/useContractPreview.ts` | 부분/준비 중 | v2 계약 미리보기 API 미제공으로 legacy apiFetch 제거 및 준비 중 처리. |
| `src/components/logistics/LogisticsPipelineBoard.tsx` | 옮김 | `useLogisticsPipeline` 훅을 통한 v2 sales-orders, purchase-orders, parties 연동 완료. |
| `src/hooks/logistics/useLogisticsPipeline.ts` | 옮김 | v2 `v2List` 및 `useV2Realtime` 연동 완료. |
| `src/hooks/sales/useClientPriceList.ts` | 보류 | 대상 화면(scm, estimates, quotations, sales-contracts)의 구성요소가 아니며, owns 밖 `SalesOrderForm` 및 `PriceListFrame`에서 사용 중. v2 계약단가 해석 API 미비로 보류. |
| `components/SCM/TradeLcInfoWidget` | 보류 | owns 밖 공용 컴포넌트로 변경 대상 제외(PLAN.md 명시). |

---

## 2. 쓴 자원·필드

- **`sales-quotations`** (`src/server/resources/domains/sales_purchase_sales.ts:46`)
  - 필드: `document_no`, `party_id`, `opportunity_id`, `quotation_date`, `valid_until`, `total_supply_krw`, `total_tax_krw`, `total_amount_krw`, `currency_code`, `status`
- **`sales-quotation-lines`** (`src/server/resources/domains/sales_purchase_sales.ts:80`)
  - 필드: `quotation_id`, `line_no`, `item_id`, `quantity`, `unit_price`, `discount_amount_krw`, `tax_amount_krw`
- **`sales-contracts`** (`src/server/resources/domains/sales_purchase_sales.ts:109`)
  - 필드: `document_no`, `party_id`, `quotation_id`, `starts_on`, `ends_on`, `status`
- **`parties`** (`src/server/resources/domains/master.ts:11`)
  - 필드: `party_code`, `legal_name`, `trade_name`, `tax_number`
- **`items`** (`src/server/resources/domains/master.ts:51`)
  - 필드: `sku`, `name`, `base_uom_id`, `tracking_type`, `safety_stock_qty`
- **`shipments`** (`src/server/resources/domains/inventory_logistics_logistics.ts:76`)
  - 필드: `document_no`, `carrier_id`, `sales_order_id`, `tracking_no`, `shipped_at`, `delivered_at`, `status`
- **`sales-returns`** (`src/server/resources/domains/sales_purchase_sales_orders.ts:28`)
  - 필드: `status`
- **`quality-claims`** (`src/server/resources/domains/quality_finance_claims.ts:25`)
  - 필드: `status`

---

## 3. 자원 보강 필요 표

| 자원 | 필드 / 액션 | 옛 사용처 파일:줄 | 사유 및 비고 |
|---|---|---|---|
| `sales-contracts` | `days_left` (계산 열) | `src/components/sales/contracts/ContractList.tsx:146` | 화면에 "준비 중" 표시 |
| `sales-contracts` | `display_state` (상세 운영 상태) | `src/components/sales/contracts/ContractList.tsx:58` | SCHEDULED/ACTIVE_RUNNING 등 상태 구분 필요, 현재 status로 표시 |
| `sales-contracts` | `signed_on`, `signed_recorded_by`, `signed_recorded_at` | `src/components/sales/contracts/ContractSignedField.tsx:60` | 계약서 서명 일자 및 기록자 메타데이터 필드 부재 |
| `sales-contracts` | `terminate` (중도 해지 액션), `terminated_on`, `terminate_reason` | `src/components/sales/contracts/TerminateDialog.tsx:76` | 계약 해지 트랜잭션 및 상태 전이 미지원으로 비활성화 |
| `sales-contracts` | `payment_terms`, `delivery_terms`, `special_terms` | `src/components/sales/contracts/ContractDetail.tsx:140` | 계약 조건 메타데이터 필드 부재 |
| `sales-contracts` | `lines` (`sales-contract-lines` 품목 자원) | `src/components/sales/contracts/ContractDetail.tsx:150` | 단가계약 품목 상세 서브자원 미등록 |
| `price-lists` / `price-rules` | `client_id` 기반 계약단가 해석 및 CRUD API | `src/hooks/sales/useClientPriceList.ts:30,46,87` | 마스터 price-lists/rules 연동 API 미비로 훅 보류 |
| `trade-lc` | `TradeLcInfoWidget` | `src/app/[lang]/scm/components/ScmFeed.tsx:52` | `components/SCM/TradeLcInfoWidget`은 owns 밖이라 보류 |

---

## 4. 호출부 목록

- `src/components/sales/contracts/ConvertToContractModal.tsx`:
  - `src/app/[lang]/orders/quotations/page.tsx:5`
- `src/components/sales/contracts/ContractList.tsx`:
  - `src/app/[lang]/orders/sales-contracts/page.tsx:8`
- `src/components/sales/contracts/ContractDetail.tsx`:
  - `src/app/[lang]/orders/sales-contracts/page.tsx:9`
- `src/components/sales/contracts/contractScreens.logic.ts`:
  - `src/app/[lang]/orders/sales-contracts/page.tsx:10`
  - `src/components/sales/contracts/ContractList.tsx:11`
  - `src/components/sales/contracts/ContractDetail.tsx:12`
  - `src/components/sales/contracts/ContractSignedField.tsx:8`
  - `src/components/sales/contracts/TerminateDialog.tsx:9`
  - `src/components/sales/contracts/contractScreens.logic.test.ts:3`
- `src/components/sales/contracts/convertModal.logic.ts`:
  - `src/components/sales/contracts/ConvertToContractModal.tsx:14`
  - `src/components/sales/contracts/ConvertLinesTable.tsx:5`
  - `src/components/sales/contracts/useContractPreview.ts:6`
  - `src/components/sales/contracts/TerminateDialog.tsx:10`
  - `src/components/sales/contracts/convertModal.logic.test.ts:3`
- `src/components/sales/contracts/ConvertLinesTable.tsx`:
  - `src/components/sales/contracts/ConvertToContractModal.tsx:15`
- `src/components/sales/contracts/ContractSignedField.tsx`:
  - `src/components/sales/contracts/ContractDetail.tsx:14`
- `src/components/sales/contracts/TerminateDialog.tsx`:
  - `src/components/sales/contracts/ContractDetail.tsx:15`
- `src/components/sales/contracts/SalesContractPrint.tsx`:
  - `src/components/sales/contracts/ContractDetail.tsx:16`
- `src/components/sales/contracts/useContractPreview.ts`:
  - `src/components/sales/contracts/ConvertToContractModal.tsx:14`
- `src/components/logistics/LogisticsPipelineBoard.tsx`:
  - `src/app/[lang]/scm/components/ScmFeed.tsx:6`
- `src/hooks/logistics/useLogisticsPipeline.ts`:
  - `src/components/logistics/LogisticsPipelineBoard.tsx:4`
- `src/hooks/sales/useClientPriceList.ts`:
  - `src/components/SCM/SalesOrderForm.tsx:12` (owns 밖)
  - `src/components/sales/price-list/PriceForm.tsx:8` (owns 밖)
  - `src/components/sales/price-list/PriceListFrame.tsx:10` (owns 밖)
  - `src/components/sales/price-list/exportPriceListExcel.ts:4` (owns 밖)
- `src/app/[lang]/scm/components/ScmDashboardContent.tsx`:
  - `src/app/[lang]/scm/components/ScmFeed.tsx:8`
- `src/app/[lang]/orders/estimates/components/EstimatesContent.tsx`:
  - `src/app/[lang]/orders/estimates/page.tsx:4`
- `src/app/[lang]/orders/estimates/new/components/EstimatesNewContent.tsx`:
  - `src/app/[lang]/orders/estimates/new/page.tsx:4`
- `src/app/[lang]/orders/quotations/components/QuotationList.tsx`:
  - `src/app/[lang]/orders/quotations/page.tsx:10`
- `src/app/[lang]/orders/quotations/components/QuotationForm.tsx`:
  - `src/app/[lang]/orders/quotations/page.tsx:9`
  - `src/app/[lang]/orders/estimates/new/components/EstimatesNewContent.tsx:8`
- `src/app/[lang]/orders/quotations/components/useQuotations.ts`:
  - `src/app/[lang]/orders/quotations/page.tsx:7`
  - `src/app/[lang]/orders/estimates/new/components/EstimatesNewContent.tsx:6`
- `src/app/[lang]/orders/quotations/components/useQuotationForm.ts`:
  - `src/app/[lang]/orders/quotations/page.tsx:8`
  - `src/app/[lang]/orders/estimates/new/components/EstimatesNewContent.tsx:7`

---

## 5. owns 경로 레거시 호출 grep 결과

명령:
```bash
git grep -ln -E "@/lib/firebase|from 'firebase|apiFetch|fetch\('/api/" -- "src/app/[lang]/scm" "src/app/[lang]/orders/estimates" "src/app/[lang]/orders/quotations" "src/app/[lang]/orders/sales-contracts" "src/components/sales/contracts" "src/hooks/sales/useClientPriceList.ts" "src/components/logistics" "src/hooks/logistics"
```

출력:
```
src/hooks/sales/useClientPriceList.ts
```
(모든 대상 화면 및 컴포넌트에서 레거시 호출 전원 제거 완료. 유일하게 남은 `useClientPriceList.ts`는 대상 화면이 아니며 외부 컴포넌트 호환성을 위해 보류된 파일임)

---

## 6. verify 각 명령 실제 실행 결과 및 exit code

| 검증 단계 | 명령어 | 결과 | exit code |
|---|---|---|---|
| 1. TypeScript 타입 검사 | `npx tsc --noEmit -p .` | PASS (0 errors) | 0 |
| 2. UI 회귀 및 신규 시험 | `npx vitest run -c vitest.ui.config.mts` | PASS (32 files passed, 102 tests passed) | 0 |
| 3. 200줄 라인 가드 | `node scripts/harness/line-guard.mjs` | PASS (200줄 초과 파일 개수: 0) | 0 |
| 4. ESLint 정적 분석 | `npx eslint "src/app/[lang]/scm" "src/app/[lang]/orders/estimates" "src/app/[lang]/orders/quotations" "src/app/[lang]/orders/sales-contracts" src/components/sales/contracts src/hooks/sales/useClientPriceList.ts src/components/logistics src/hooks/logistics --ext .ts,.tsx --max-warnings=0` | PASS (0 warnings, 0 errors) | 0 |
| 5. 금지 패턴 grep 검사 | `! grep -rnE "0{8}-0{4}-0{4}\|\\|\\| *1\\b\|catch\\(\\(\\) *=> *null\|Number\\([^)]*_krw" ...` | PASS (위반 패턴 없음) | 0 |


---

## 2차 보정

### 1. 1차 보고 정정 내역
- **`useLogisticsPipeline` 훅 및 물류 파이프라인 정정**:
  - 1차에서 구 Firestore 상태 상수(`WAITING_SHIPMENT`, `PARTIALLY_SHIPPED`, `PENDING_INBOUND`)로 필터링하여 실제 v2 상태 전이(`APPROVED`, `PARTIALLY_FULFILLED` / `ISSUED`, `PARTIALLY_RECEIVED`) 데이터를 걸러내 출고·입고 대기열 목록이 항상 비어 있었던 점을 정정했습니다.
  - v2 자원에 없는 `total_amount`를 Number로 파싱하여 0으로 왜곡하고, 목록에 품목 행이 없음에도 `remaining_qty`를 0으로 지어냈던 점을 정정하여, `total_amount_krw` 문자열 보존 및 `formatKrw`(BigInt 기반 포맷팅)를 적용하고, 품목 행 미제공 시 `remaining_qty: null` 처리 후 UI에 "준비 중"으로 표시하도록 수정했습니다.
  - `catch` 블록에서 에러를 삼켜 빈 목록을 성공처럼 렌더링하던 결함을 수정하여 `error` 상태를 반환하고 `LogisticsPipelineBoard`에서 오류 화면을 노출하도록 보정했습니다.
- **`scm` 대시보드 KPI 정정**:
  - 실제 운영 모드에서 `inboundPendingCount`가 0으로 고정(하드코딩)되어 있던 결함을 정정하여, v2 `purchase-orders` 자원에서 `ISSUED` 및 `PARTIALLY_RECEIVED` 상태의 건수를 동적으로 집계하도록 수정했습니다. (데모 모드 분기는 4건 기존 유지)
- **`ContractDetail.tsx` 견적 링크 및 상세 조건 상태**:
  - 견적 원본 링크 텍스트에 `quotation_id` UUID가 그대로 노출되던 문제를 v2 `sales-quotations`의 실제 열 `document_no`를 조회하여 표시하도록 수정(조회 불가 시 "견적 보기" 폴백).
  - 단가계약 품목 상세(`sales-contract-lines`) 및 지급·인도·특약 조건은 v2 자원 미제공으로 현재 비어 있으며 UI 상에 "준비 중"으로 정상 처리되어 있음을 명시합니다.

### 2. 바꾼 파일 및 줄 번호
- `src/hooks/logistics/pipelineMappers.ts:4-7,15,25,48-93`: v2 상태 상수 전이값 반영, `PipelineOrderCard.remaining_qty: number | null`, `PipelinePoCard.total_amount_krw: string | null`, `formatKrw` BigInt 포맷터 추가
- `src/hooks/logistics/pipelineMappers.test.ts:7,25,29-31,45-46`: v2 상태 상수 단언 갱신 및 `total_amount_krw` 검증
- `src/hooks/logistics/useLogisticsPipeline.ts:29,43,77-80,98-105`: error 상태 관리 및 반환, v2 목록 집계
- `src/components/logistics/LogisticsPipelineBoard.tsx:12,18-28,60,94-96`: error 배너 노출, remaining_qty "준비 중" 표시, BigInt 포맷 금액 렌더링
- `src/app/[lang]/scm/components/ScmDashboardContent.tsx:25-27,42,48-55,77`: inboundPendingCount v2 purchase-orders 동적 집계 및 realtime purchase_order 추가
- `src/app/[lang]/scm/components/ScmKpiSummary.tsx:9,52`: inboundPendingCount null 허용 및 "준비 중" 렌더링
- `src/components/sales/contracts/ContractDetail.tsx:37,50-59,66,152`: quotation document_no 조회 및 링크 표시, re-render loop 방지 안정화
- `src/app/[lang]/scm/__tests__/scm.ui.test.tsx:70-80,89`: purchase-orders 모킹 및 inboundPendingCount 2건 검증
- `src/app/[lang]/orders/sales-contracts/__tests__/salesContracts.ui.test.tsx:106-150`: ContractDetail quotation document_no 렌더링 및 uuid 노출 차단 검증
- `src/hooks/logistics/__tests__/useLogisticsPipeline.test.ts:1-108`: v2 상태 필터링 2건/2건, 에러 상태 격리 신규 단위 시험
- `src/components/logistics/__tests__/LogisticsPipelineBoard.ui.test.tsx:1-110`: UI 보드 통합 렌더링 및 BigInt 금액 표시 신규 UI 시험

### 3. 시험 이름
- **`src/hooks/logistics/__tests__/useLogisticsPipeline.test.ts`**:
  - `수주 4건 중 APPROVED·PARTIALLY_FULFILLED 2건, 발주 4건 중 ISSUED·PARTIALLY_RECEIVED 2건 추출 및 BigInt 금액 유지`
  - `목록 요청이 실패하면 error 상태를 세우고 빈 목록을 성공처럼 보이지 않는다`
- **`src/components/logistics/__tests__/LogisticsPipelineBoard.ui.test.tsx`**:
  - `출고 대기 2건과 입고 대기 2건을 렌더링하고 BigInt 포맷 금액을 표시한다`
  - `목록 요청이 실패하면 오류 화면을 보여주고 빈 목록을 성공처럼 보이지 않는다`
- **`src/hooks/logistics/pipelineMappers.test.ts`**:
  - `수주 카드: 남은 수량 있는 품목만 접어서 첫 품목 + 외 n건`
  - `수주 카드: 품목 없음·이상값에도 깨지지 않음`
  - `발주 카드: po_number·공급사·예정일`
  - `최신순 정렬(Timestamp·문자열 혼용)`
  - `상태 기준: 승인 전 수주·옛 가짜 상태 미포함`
- **`src/app/[lang]/scm/__tests__/scm.ui.test.tsx`**:
  - `loads KPI metrics from v2 resources with only listColumns keys`
- **`src/app/[lang]/orders/sales-contracts/__tests__/salesContracts.ui.test.tsx`**:
  - `renders sales-contracts list from v2 with parties mapping and rejects fabricated keys`
  - `ContractDetail renders quotation document_no instead of uuid, or fallback 견적 보기`

### 4. verify 각 명령 exit code 및 실제 실행 결과

| 검증 단계 | 명령어 | 결과 원문 요약 | exit code |
|---|---|---|---|
| 1. TypeScript 타입 검사 | `npx tsc --noEmit -p .` | 0 errors | 0 |
| 2. UI 회귀 및 신규 시험 | `npx vitest run -c vitest.ui.config.mts` | Test Files: 33 passed (33) / Tests: 105 passed (105) | 0 |
| 3. 물류 훅 시험 | `npx vitest run src/hooks/logistics` | Test Files: 2 passed (2) / Tests: 7 passed (7) | 0 |
| 4. 200줄 라인 가드 | `node scripts/harness/line-guard.mjs` | PASS (200줄 초과 파일 개수: 0) | 0 |
| 5. ESLint 정적 분석 | `npx eslint src/hooks/logistics src/components/logistics "src/app/[lang]/scm" src/components/sales/contracts/ContractDetail.tsx --ext .ts,.tsx --max-warnings=0` | 0 warnings, 0 errors | 0 |
| 6. 금지 패턴 grep 1 | `! grep -rnE "WAITING_SHIPMENT\|PARTIALLY_SHIPPED\|PENDING_INBOUND\|inboundPendingCount: 0,\|total_amount\b[^_]" ...` | 위반 패턴 없음 (grep exit code 1) | 0 |
| 7. 금지 패턴 grep 2 | `! grep -rnE "0{8}-0{4}-0{4}\|\|\| *1\b\|catch\(\(\) *=> *null\|Number\([^)]*_krw" ...` | 위반 패턴 없음 (grep exit code 1) | 0 |
