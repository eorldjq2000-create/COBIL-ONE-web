---
intent: PGR10-K6a — 화면 연결 2차(창고). 데이터 처리가 있는 공용 컴포넌트·훅을 owns 로 잡아 화면 warehouse/** 6개의 Firestore·옛 /api 호출을 v2 로 옮긴다. 자원 보강 R1(재고 잔액 창고 열·안전재고)이 통합에 들어가 막힘이 풀렸다.
risk: high
owns:
  - "src/app/[lang]/warehouse/**"
  - "src/components/warehouse/**"
  - "src/components/inventory/serials/**"
  - src/hooks/useWarehouseDetail.ts
  - src/hooks/useWarehouseTransactions.ts
  - src/hooks/useMasterItems.ts
  - src/hooks/useItemTable.ts
  - src/hooks/useScanResultHandler.ts
  - src/hooks/useBranchTransfer.ts
  - "src/hooks/warehouse-detail/**"
  - "src/hooks/warehouse/**"
  - "src/hooks/clients/**"
  - "src/hooks/branch-transfer/**"
  - "src/hooks/masterItems/**"
  - vitest.ui.config.mts (include 두 줄만, 이미 있으면 그대로)
  - REPORT_PGR10-K6a.md
owns_source: 클로드 확인(11-08 07:35, rebuild/pgr2-int e998f87c) — 서브에이전트 조사로 데이터 호출 위치 확인. components/warehouse 의 WarehouseCapacityField.tsx:4·ClientsContent.tsx:20·AbcXyzPanel.tsx:52·WarehouseCapacityCard.tsx:40·clients/ClientsTable.tsx:52, inventory/serials/SerialLedgerContent.tsx:27, useWarehouseDetail.ts:4, useWarehouseTransactions.ts:4, useMasterItems.ts:3, masterItems/masterItemsFetcher.ts:1, useItemTable.ts:11, useScanResultHandler.ts:4, useBranchTransfer.ts:4, branch-transfer/useBranchTransferSubscriptions.ts:2, warehouse-detail/useWarehouseFolderDnD.ts:71·useWarehouseFolderOperations.ts:30, warehouse/useBulkTransactionPaste.ts:4, clients/useClientMutations.ts:41·useClientsData.ts:4, warehouse/shorts useShortsItems.ts:4·useCreateShortagePr.ts:33. 대응 자원: inventory_logistics_stock.ts(warehouses:68, stock-locations:81, inventory-lots:94, inventory-serials:110, inventory-reservations:120, inventory-counts:137), inventory_logistics_ledger.ts(stock-movements:76, stock-balances:107, abc-xyz-analyses:143), sales_purchase_purchase.ts(purchase-requisitions:47), master.ts(items:51, parties:11). hooks/masterItems 는 SCM 쪽(components/SCM, hooks/scm)도 쓴다 — 내보내는 이름·반환 모양을 바꾸지 마라(안만 v2 로). components/warehouse 는 components/sales 도 import 한다 — 같은 규칙. 건드리지 않는 공용: hooks/mydb-dashboard(대시보드), components/inventory 의 serials 밖 파일(출고 화면 공유), hooks/useModuleGuard.ts.
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.ui.config.mts && node scripts/harness/line-guard.mjs && npx eslint "src/app/[lang]/warehouse" src/components/warehouse src/components/inventory/serials src/hooks/warehouse-detail src/hooks/warehouse src/hooks/clients src/hooks/branch-transfer src/hooks/masterItems --ext .ts,.tsx --max-warnings=0 && ! grep -rnE "0{8}-0{4}-0{4}|\|\| *1\b|catch\(\(\) *=> *null|Number\([^)]*_krw" "src/app/[lang]/warehouse" src/components/warehouse src/components/inventory/serials src/hooks/warehouse-detail src/hooks/warehouse src/hooks/clients src/hooks/branch-transfer src/hooks/masterItems --include=*.ts --include=*.tsx --exclude-dir=__tests__
attempt: 1
open:
  - none
---

**먼저 A:/lanes/_K_RULES.md 를 끝의 "금지 목록"까지 읽고 그 규칙·할 일 0~3·REPORT 형식을 그대로 따른다.** REPORT 파일 이름은 REPORT_PGR10-K6a.md. 포그라운드로만, 하위 에이전트 금지, 커밋·push 금지, BOM 없이.

대상 화면: warehouse/lists/master, warehouse/lists/[id], warehouse/serials, warehouse/shorts, warehouse/transactions, warehouse/[[...slug]](거래처·지점 이동·입출고·대시보드 분기).
- 재고 이동은 stock-movements 기록으로만(잔액 stock-balances 를 화면에서 직접 고치지 마라). 이동 생성 API 가 없거나 readOnly 면 그 버튼은 "준비 중".
- 창고 용량 검증·부족재고 집계처럼 서버 계산이 필요한 것은 자원이 없으면 "준비 중" + 자원 보강 필요 표.
- 수량은 numeric 문자열 — Number 로 바꿔 계산하지 말고 표시만.
- verify 마지막 grep 은 owns 경로 운영 코드 전체를 본다. 기존 줄이 걸려도 owns 안이면 고쳐라. 문자열을 쪼개 피하지 마라.
