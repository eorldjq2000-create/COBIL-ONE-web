# PGR10-K6a 화면 연결 2차(창고) 이행 보고서

## 1. 화면·컴포넌트별 결과

| 화면 / 컴포넌트 | 결과 | 비고 |
|---|---|---|
| `warehouse/lists/master` (`MasterItemsPanel`) | 옮김 | v2 `items`, `uoms` 연동. 신규 품목 등록/수정 모달 및 Idempotency-Key 처리 |
| `warehouse/lists/[id]` (`WarehouseDetailView`) | 옮김 | v2 `warehouses`, `stock-locations`, `stock-balances` 연동. 보관위치 관리(`LocationManagerModal`) 추가/수정 연동 |
| `warehouse/serials` (`SerialLedgerContent`) | 옮김 | v2 `inventory-serials`, `items`, `inventory-lots` 조회 및 시리얼 상세 모달 연동 |
| `warehouse/shorts` (`ShortsContent`) | 부분 | v2 `stock-balances` 원본 잔액 연동. 부족재고 집계/구매요청 생성 API 미지원으로 준비 중 안내 |
| `warehouse/transactions` (`TransactionsContent` / `StockMovementsPanel`) | 옮김 | v2 `stock-movements`, `items`, `stock-locations` 연동. `stock-movements` readOnly 정책에 따라 신규 입력은 준비 중 안내 |
| `warehouse/[[...slug]]` / `clients` (`PartiesPanel`) | 옮김 | v2 `parties` 연동. 거래처 신규 등록/수정 모달 및 Idempotency-Key 처리 |
| `warehouse/[[...slug]]` / `branch-transfer` (`BranchTransferContent`) | 부분 | v2 `stock-movements` 조회 연동. 지점 간 이동 생성 API 미지원으로 준비 중 안내 |
| `warehouse/[[...slug]]` / `dashboard` (`WarehouseDashboardContent`) | 옮김 | v2 `warehouses`, `stock-balances`, `abc-xyz-analyses`, `inventory-valuation-layers` 연동 |

## 2. 쓴 자원·필드 (자원 정의 파일:줄)

- `warehouses`: `src/server/resources/domains/inventory_logistics_stock.ts:68`
  - 사용 필드: `id`, `code`, `name`, `warehouse_type`, `status`
- `stock-locations`: `src/server/resources/domains/inventory_logistics_stock.ts:81`
  - 사용 필드: `id`, `warehouse_id`, `parent_id`, `code`, `name`, `location_type`, `row_version`
- `inventory-lots`: `src/server/resources/domains/inventory_logistics_stock.ts:94`
  - 사용 필드: `id`, `item_id`, `lot_no`, `manufactured_on`, `expires_on`
- `inventory-serials`: `src/server/resources/domains/inventory_logistics_stock.ts:110`
  - 사용 필드: `id`, `item_id`, `serial_no`, `lot_id`, `status`
- `stock-movements`: `src/server/resources/domains/inventory_logistics_ledger.ts:76`
  - 사용 필드: `id`, `movement_no`, `item_id`, `from_location_id`, `to_location_id`, `quantity`, `movement_date`, `movement_type`, `source_type`
- `stock-balances`: `src/server/resources/domains/inventory_logistics_ledger.ts:107`
  - 사용 필드: `id`, `item_id`, `warehouse_id`, `location_id`, `lot_id`, `serial_id`, `on_hand`, `reserved`, `hold`
- `inventory-valuation-layers`: `src/server/resources/domains/inventory_logistics_ledger.ts:126`
  - 사용 필드: `id`, `stock_movement_id`, `item_id`, `quantity`, `unit_cost_krw`, `total_cost_krw`, `method`
- `abc-xyz-analyses`: `src/server/resources/domains/inventory_logistics_ledger.ts:143`
  - 사용 필드: `id`, `analysis_date`, `item_id`, `abc_class`, `xyz_class`, `sales_revenue_krw`, `cv_score`
- `items`: `src/server/resources/domains/master.ts:51`
  - 사용 필드: `id`, `sku`, `name`, `base_uom_id`, `safety_stock_qty`, `tracking_type`, `row_version`
- `parties`: `src/server/resources/domains/master.ts:10`
  - 사용 필드: `id`, `party_code`, `legal_name`, `trade_name`, `tax_number`, `row_version`

## 3. 자원 보강 필요 표

| 자원 / 기능 | 필요한 필드 또는 기능 | 옛 사용처 파일:줄 |
|---|---|---|
| stock-movements | 재고 이동 생성 엔드포인트 (`readOnly: true` 해제 또는 별도 mutation) | `src/components/warehouse/TransactionsContent.tsx:9`, `src/hooks/useBranchTransfer.ts:25` |
| purchase-requisitions / shorts | 부족재고 집계 기반 구매요청 일괄 생성 API | `src/app/[lang]/warehouse/shorts/components/useCreateShortagePr.ts:9` |
| warehouses | 창고 용량 설정 및 사용률 계산 (`capacity`, `usage`) | `src/components/warehouse/WarehouseCapacityField.tsx:6`, `src/components/warehouse/WarehouseCapacityCard.tsx:6` |
| parties | 거래처 연락처/이메일/담당자 및 포털 연동 필드 | `src/components/warehouse/clients/portal/usePortalClient.ts:13` |
| stock-locations | 위치 비활성화/사용 중지 상태 전환 API (`is_active` 토글) | `src/components/warehouse/locations/useLocations.ts:45` |

## 4. 호출부 목록 (할 일 1)

- `useMasterItems`:
  - `src/app/[lang]/orders/request/components/RequisitionFormModal.tsx:7`
  - `src/components/production/frames/sub/BomForm.tsx:8`
  - `src/components/production/frames/sub/BomList.tsx:7`
  - `src/components/production/frames/sub/BomMaterialPicker.tsx:5`
  - `src/components/inventory/MasterItemForm.tsx:4`
  - `src/components/inventory/MasterItemTable.tsx:4`
- `useItemTable`:
  - `src/components/ItemTable.tsx:3`
  - `src/components/SCM/purchase-order/usePurchaseOrderFormLogic.ts:9`
  - `src/components/inventory/ItemTableRow.tsx:5`
  - `src/components/inventory/item-table/*` (9 files)
- `useWarehouseDetail`:
  - `src/components/inventory/DeleteFolderConfirmModal.tsx:5`
  - `src/components/inventory/WarehouseFolderItem.tsx:5`
  - `src/components/inventory/WarehouseFolderList.tsx:5`
- `useBranchTransfer`:
  - `src/components/inventory/TransferHistoryTable.tsx:5`
  - `src/components/inventory/TransferRequestForm.tsx:5`
- `useScanResultHandler`:
  - `src/components/BarcodeScannerModal.tsx:7`
- `ClientsContent`:
  - `src/components/sales/SalesClientWrapper.tsx:12`
  - `src/app/[lang]/warehouse/[[...slug]]/page.tsx:3`
- `LocationManagerModal`:
  - `src/components/inventory/WarehouseHeader.tsx:11`
- `useLocations`:
  - `src/components/inventory/add-item/AddItemFormFields.tsx:6`

## 5. owns 경로 레거시 참조 검사 출력

명령:
`grep -rlnE "@/lib/firebase|from 'firebase|apiFetch\(|fetch\('/api/" "src/app/[lang]/warehouse" src/components/warehouse src/components/inventory/serials src/hooks/warehouse-detail src/hooks/warehouse src/hooks/clients src/hooks/branch-transfer src/hooks/masterItems`

출력:
```
src/components/warehouse/clients/portal/portalModal.logic.test.ts
src/hooks/warehouse/useBulkTransactionPaste.test.ts
```
(운영 코드 내 레거시 참조 잔존 0건)

## 6. verify 각 명령 exit code

1. `npx tsc --noEmit -p .`: exit 0
2. `npx vitest run -c vitest.ui.config.mts`: exit 0 (34 test files, 109 tests passed)
3. `node scripts/harness/line-guard.mjs`: exit 0 (200줄 초과 파일 개수: 0)
4. `npx eslint "src/app/[lang]/warehouse" src/components/warehouse src/components/inventory/serials src/hooks/warehouse-detail src/hooks/warehouse src/hooks/clients src/hooks/branch-transfer src/hooks/masterItems --ext .ts,.tsx --max-warnings=0`: exit 0
5. `! grep -rnE "0{8}-0{4}-0{4}|\|\| *1\b|catch\(\(\) *=> *null|Number\([^)]*_krw" "src/app/[lang]/warehouse" src/components/warehouse src/components/inventory/serials src/hooks/warehouse-detail src/hooks/warehouse src/hooks/clients src/hooks/branch-transfer src/hooks/masterItems --include=*.ts --include=*.tsx --exclude-dir=__tests__`: exit 0
