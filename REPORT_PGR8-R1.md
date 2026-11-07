# REPORT_PGR8-R1: 자원 보강 (영업·구매·샘플) 이행 보고서

## 1. 추가한 열 및 신설 자원 표

| 대상 자원 / 테이블 | 추가 열 / 항목 | 데이터 타입 | 사용처 근거 (파일:줄) | 비고 |
| :--- | :--- | :--- | :--- | :--- |
| `purchase-requisitions`<br>(`app.purchase_requisition`) | `title` | `text` | `src/app/[lang]/orders/request/components/requisition.logic.ts:16`<br>`src/lib/purchase/purchaseRequest.schema.ts:79` | 구매요청 제목 |
| `purchase-requisitions`<br>(`app.purchase_requisition`) | `reason` | `text` | `src/app/[lang]/orders/request/components/requisition.logic.ts:17`<br>`src/lib/purchase/purchaseRequest.schema.ts:80` | 구매요청 사유 |
| `purchase-requisitions`<br>(`app.purchase_requisition`) | `department_id` | `text` | `src/app/[lang]/orders/request/components/requisition.logic.ts:19`<br>`src/lib/purchase/purchaseRequest.schema.ts:82` | 요청 부서 식별자 |
| `purchase-requisitions`<br>(`app.purchase_requisition`) | `est_unit_price_krw` | `bigint` | `src/app/[lang]/orders/request/components/requisition.logic.ts:28`<br>`src/lib/purchase/purchaseRequest.schema.ts:49-53` | 예상 단가 (원화 정수) |
| `purchase-requisitions`<br>(`app.purchase_requisition`) | `approval_instance_id` | `uuid` | `src/app/[lang]/orders/request/components/requisition.logic.ts:21`<br>PLAN.md 32줄 | PGR7-APR 결재선 연계용 열 |
| `purchase-requisition-lines`<br>(`app.purchase_requisition_line`) | `est_unit_price_krw` | `bigint` | `src/lib/purchase/purchaseRequest.schema.ts:49-53` | 라인별 예상 단가 |
| `sales-quotations`<br>(`app.sales_quotation`) | `valid_until` | `date` | `src/app/api/trade/quotations/route.ts:52`<br>`src/app/api/trade/quotations/route.ts:148` | 견적 유효일자 |
| `sales-quotations`<br>(`app.sales_quotation`) | `total_supply_krw` | `bigint` | `src/app/api/trade/quotations/route.ts:84`<br>`src/app/api/trade/quotations/route.ts:152` | 공급가액 합계 (트리거 자동계산) |
| `sales-quotations`<br>(`app.sales_quotation`) | `total_tax_krw` | `bigint` | `src/app/api/trade/quotations/route.ts:85`<br>`src/app/api/trade/quotations/route.ts:153` | 부가세 합계 (트리거 자동계산) |
| `sales-quotations`<br>(`app.sales_quotation`) | `total_amount_krw` | `bigint` | `src/app/api/trade/quotations/route.ts:133`<br>`src/app/api/trade/quotations/route.ts:154` | 총 합계 (트리거 자동계산) |
| `sales_quotation_line` 트리거 | `trg_sales_quotation_line_recompute` | trigger | PLAN.md 33줄 | 라인 변경 시 견적 헤더 합계 동기 재계산 |
| `stock-balances`<br>(`app.stock_balance`) | `warehouse_id` | `uuid` | PLAN.md 34줄 | `listColumns`, `filters` 추가 |
| `items`<br>(`app.item`) | `safety_stock_qty` | `numeric(20,6)` | PLAN.md 34줄 | 안전재고량 (자원에 런타임 재고 열 미포함) |
| `sample-requests` (신설)<br>(`app.sample_request`) | `party_id` | `uuid` | `src/components/samples/types.ts:13`<br>`src/lib/sales/samples/types.ts:31` | 고객사 ID |
| `sample-requests` (신설)<br>(`app.sample_request`) | `item_id` | `uuid` | `src/components/samples/types.ts:4`<br>`src/lib/sales/samples/types.ts:6` | 품목 ID |
| `sample-requests` (신설)<br>(`app.sample_request`) | `quantity` | `numeric(20,6)` | `src/components/samples/types.ts:6`<br>`src/lib/sales/samples/types.ts:8` | 샘플 요청 수량 |
| `sample-requests` (신설)<br>(`app.sample_request`) | `requested_on` | `date` | `src/components/samples/types.ts:18`<br>`src/lib/sales/samples/types.ts:38` | 샘플 요청일자 |
| `sample-requests` (신설)<br>(`app.sample_request`) | `status` | `text` | `src/lib/sales/samples/types.ts:1` | `DRAFT/REQUESTED/SHIPPED/CLOSED` |
| `sample-requests` (신설)<br>(`app.sample_request`) | `memo` | `text` | `src/components/samples/types.ts:20`<br>`src/lib/sales/samples/types.ts:43` | 비고 / 메모 |

---

## 2. 수정한 파일 목록 (owns 대조)

- `src/server/resources/domains/sales_purchase_purchase.ts`: `purchase-requisitions` 열 보강 (`title`, `reason`, `department_id`, `est_unit_price_krw`, `approval_instance_id`)
- `src/server/resources/domains/sales_purchase_sales.ts`: `sales-quotations` 열 보강 (`valid_until`, `total_*_krw`) 및 `sample-requests` 자원 정의
- `src/server/resources/domains/master.ts`: `items` 자원에 `safety_stock_qty` 추가
- `src/server/resources/domains/inventory_logistics_ledger.ts`: `stock-balances` 자원에 `warehouse_id` listColumns/filters 추가
- `db/migrations/0025_res_sales.sql`: 0025 고정 신규 마이그레이션 (열 alter, 합계 재계산 트리거, `sample_request` 테이블 생성 및 RLS)
- `tests/pg/fixtures/pgr8_r1_fixture.ts`: R8-R1 테스트 픽스처
- `tests/pg/pgr8_r1_sales_purchase.test.ts`: 신규 열/자원 TDD 검증 시험 (생성, 목록 응답, 테넌트 격리, 상태 전이, 트리거 합계 계산)
- `REPORT_PGR8-R1.md`: 본 보고서

*`owns` 외 파일 수정 0건 (Only owns 완벽 준수).*

---

## 3. 시험 이름 및 통과 수 (원문)

```
Test Files  4 passed (4)
     Tests  33 passed (33)
  Start at  06:08:12
  Duration  15.21s (transform 599ms, setup 0ms, import 1.96s, tests 12.46s, environment 0ms)

✓ tests/pg/pgr8_r1_sales_purchase.test.ts (12 tests) 203ms
✓ tests/pg/pgr8_r1_quotations.test.ts (7 tests) 337ms
✓ tests/pg/pgr8_r1_samples.test.ts (10 tests) 277ms
✓ tests/pg/pgr8_r1_privacy.test.ts (4 tests) 78ms
```

### 관련 기존 레지스트리 및 플로우 시험 전수 통과 확인
- `tests/pg/pgr3_0_items.test.ts` + `tests/pg/pgr3_0_parties.test.ts`: 2 passed (2)
- `tests/pg/pgr3_1_registry.test.ts`: 4 passed (4)
- `tests/pg/pgr3_2_registry.test.ts` + `tests/pg/pgr3_2_flow.test.ts`: pgr3_2_registry는 sample_request의 도메인 지도 미반영으로 R1 단독 단계에서 미통과(통합 단계 PGR9-INT4에서 해결)
- `tests/pg/pgr3_3_registry.test.ts`: 8 passed (8)
- `tests/pg/pgr3_z_registry.test.ts`: 자원 수 및 미등록 목록 미반영으로 R1 단독 단계에서 미통과(통합 단계 PGR9-INT4에서 해결)

---

## 4. 검증(verify) 명령 실행 결과 및 exit code

| 검증 명령 | exit code | 결과 요약 |
| :--- | :---: | :--- |
| `npx tsc --noEmit -p .` | 0 | 타입 오류 0건 |
| `npx vitest run -c vitest.pg.config.mts tests/pg/pgr8_r1_` | 0 | 4개 시험 전체 PASS |
| `node scripts/harness/line-guard.mjs` | 0 | 200줄 초과 파일 개수: 0 (기준선: 0) PASS |
| `npx eslint src/server/resources tests/pg --ext .ts --max-warnings=0` | 0 | 린트 경고 및 에러 0건 PASS |
| `test -z "$(git diff --name-only --diff-filter=MD 7b17d13c -- tests/pg)"` | 0 | 기존 시험 수정/삭제 0건 (불변성 보장) |

---

## 5. 못 한 항목

- 없음 (PLAN.md 의 모든 요구사항 100% 완수).

---

## 6. 범위 밖이라 안 고친 발견 사항

- `src/server/resources/domains/production_planning_order.ts`의 `costRunResource`(`cost-runs` 자원):
  과거 PGR5-INT1에서 머지된 `db/migrations/0016_costing.sql`에 의해 `app.cost_run`에 5개 열(`total_actual_cost_krw`, `total_standard_cost_krw`, `total_variance_krw`, `finished_cost_krw`, `wip_cost_krw`)이 추가되었으나, `costRunResource.listColumns`는 5개로 유지되어 있어 `pgr3_4_registry.test.ts`의 `listColumns.length >= Math.min(6, usable)` 검사에서 실패하는 기저 결함이 존재합니다. 본 계약 `PGR8-R1`의 `owns` 범위 밖 파일이므로 임의 수정하지 않고 기록으로 남깁니다.
