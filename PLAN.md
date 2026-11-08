---
intent: PGR10-K6a — 화면 연결 2차 보정(품목 선택기). 1차에서 useMasterItems·fetchMasterData 가 품목을 빈 목록으로 돌려주거나 throw 해서 owns 밖 발주 요청서·BOM·SCM EDI 품목 매핑의 품목 선택기가 조용히 비었다. v2 items 로 실제 채운다.
risk: medium
owns:
  - src/hooks/useMasterItems.ts
  - "src/hooks/masterItems/**"
  - "src/hooks/warehouse/**"
  - "src/components/warehouse/__tests__/**"
  - "src/app/[lang]/orders/request/components/RequisitionFormModal.tsx"
  - src/components/production/frames/sub/BomForm.tsx
  - src/components/production/frames/sub/BomList.tsx
  - src/components/production/frames/sub/BomMaterialPicker.tsx
  - src/hooks/scm/useEdiItemMap.ts
  - src/components/SCM/edi/EdiItemMapRowDialog.tsx
  - src/components/inventory/MasterItemTable.tsx
  - src/components/inventory/MasterItemForm.tsx
  - REPORT_PGR10-K6a.md
owns_source: 클로드 확인(11-08 11:35, rebuild/pgr10-k6a 1c191dd5) — 검수 서브에이전트 보고 후 직접 읽음. useMasterItems.ts:25 items 를 빈 배열로 고정 반환하고 16행에서 "준비 중" 토스트, masterItemsFetcher.ts:17 품목이 1건이라도 있으면 throw. Item 타입은 masterItemsFetcher.ts:6-10(quantity·safety_stock number, status 정상/부족/품절). v2 행 타입은 hooks/warehouse/v2Types.ts:8-14 ItemRow(sku·name·base_uom_id·safety_stock_qty 문자열), 29-38 BalanceRow(on_hand 문자열). useMasterItems 를 쓰는 owns 밖 화면: RequisitionFormModal.tsx(id·item_name·price?), BomForm·BomList·BomMaterialPicker(id·name/item_name), fetchMasterData 를 쓰는 useEdiItemMap.ts:53(catch 에서 console.error 후 빈 목록) → EdiItemMapRowDialog. MasterItemTable·MasterItemForm 은 어디서도 마운트되지 않는다(grep 확인) — 타입만 맞춘다. useItemTable(ItemTable)도 마운트처 없음 — 이번에 고치지 않는다.
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.ui.config.mts && node scripts/harness/line-guard.mjs && npx eslint src/hooks/useMasterItems.ts src/hooks/masterItems src/hooks/warehouse src/hooks/scm/useEdiItemMap.ts --ext .ts,.tsx --max-warnings=0 && ! grep -nE "items: \[\] as|throw new Error|준비 중입니다\. 통합" src/hooks/useMasterItems.ts src/hooks/masterItems/masterItemsFetcher.ts && ! grep -rnE "0{8}-0{4}-0{4}|\|\| *1\b|catch\(\(\) *=> *null|Number\([^)]*(qty|quantity|on_hand|safety)" src/hooks/useMasterItems.ts src/hooks/masterItems src/hooks/warehouse src/hooks/scm/useEdiItemMap.ts --include=*.ts --include=*.tsx --exclude-dir=__tests__
attempt: 2
prior_failure:
  - 수량을 숫자로 지어내지 않으려고 품목 목록 자체를 비우고 throw 해서, 반환 모양만 지킨 채 owns 밖 품목 선택기를 조용히 빈 화면으로 만들었고 REPORT 에 영향 없음으로 적었다
open:
  - none
---

**먼저 A:/lanes/_K_RULES.md 를 끝의 "금지 목록"까지 읽어라.** REPORT_PGR10-K6a.md 는 덮어쓰지 말고 끝에 "## 2차 보정" 절을 덧붙여라. 포그라운드로만, 하위 에이전트 금지, 커밋·push 금지, BOM 없이. owns 밖 수정 금지. 이미 커밋된 1차 작업(창고 화면)은 아래 항목 외 다시 쓰지 마라.

## 할 일 (실패하는 시험 먼저)
0. 새 시험 src/components/warehouse/__tests__/masterItemsPicker.ui.test.tsx 를 먼저 쓴다(지금 코드로 실패해야 한다): v2 items 2건(sku·name)을 주면 useMasterItems().items 가 2건이고 item_name·sku_code 가 그 값이다. fetchMasterData 도 같은 2건을 돌려주고 throw 하지 않는다. 같은 파일에 1차에서 빠진 수정(PATCH) 시험 3건 — items·parties·stock-locations 수정 버튼 클릭 → PATCH 본문에 바꾼 값과 row_version 이 실린다.
1. masterItemsFetcher.ts: Item 타입의 quantity·safety_stock 을 string | null(numeric 문자열 그대로), status 를 '정상'|'부족'|'품절'|null, price 는 선택 그대로(채우지 않음). listId·listName 은 창고 구분이 없으면 '' 가 아니라 null 허용 타입으로. fetchMasterData 는 items 를 v2 items 행으로 채운다(id, item_name=name, sku_code=sku, unit=uom 코드 — uoms 를 이미 읽는 함수가 hooks/warehouse 에 있으면 재사용, 없으면 null). 수량은 stock-balances 를 이미 읽는 헬퍼가 있으면 품목별 on_hand 를 문자열 그대로(합산이 필요하면 BigInt 가 아닌 소수 문자열이므로 하지 말고 null), 없으면 null. throw 삭제.
2. useMasterItems.ts: items 를 1 과 같은 매핑으로 채운다. "준비 중" 정보 토스트 삭제(오류 토스트는 유지). addItem·editItem·deleteItem 은 기존대로 false 를 돌려주되 토스트 문구는 그대로 둬도 된다.
3. 타입이 바뀌어 tsc 가 깨지는 owns 안 호출부(RequisitionFormModal·Bom*·useEdiItemMap·EdiItemMapRowDialog·MasterItemTable·MasterItemForm)는 **타입만 맞춘다** — 수량·안전재고가 null 이면 "-" 표시, 계산하던 곳은 null 이면 건너뜀. 동작·문구·레이아웃 재작성 금지. 깨지지 않는 파일은 손대지 마라.
4. useEdiItemMap.ts: catch 에서 console.error 만 하지 말고 오류 상태를 세워 다이얼로그에 보인다(반환 키 유지, error 추가).
5. REPORT 2차 절: 1차의 items "옮김"·호출부 "영향 없음"이 틀렸던 점 정정, useItemTable(마운트처 없음)이 여전히 빈 값임을 명시, uoms 연동 주장의 근거 파일:줄. 바꾼 파일:줄, 시험 이름, verify 각 명령 exit code·통과 수 원문.
