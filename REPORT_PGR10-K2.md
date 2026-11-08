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
