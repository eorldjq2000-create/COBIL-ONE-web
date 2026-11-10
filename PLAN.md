---
intent: "PGR24-ISCR — '준비 중'으로 막힌 재고 입출고 생성 화면과 지점 간 이동 화면을 기존 v2 재고 API 로 실제 연결하고, 시스템설정 메뉴를 권한 있는 사람에게만 보이게 한다(핵심 경로 E2E 3종의 전제)."
risk: medium
bundle: "핵심 경로 E2E(stock-flow·branch-transfer·login-menu)가 기다리는 화면 3건을 한 계약으로."
owns:
  - "src/utils/permissions/**"
  - "src/locales/en.json"
  - "src/locales/ko.json"
  - src/components/warehouse/TransactionsContent.tsx
  - src/components/warehouse/BranchTransferContent.tsx
  - src/components/warehouse/StockMovementForm*.tsx
  - src/components/warehouse/BranchTransferForm*.tsx
  - src/components/warehouse/__tests__/**
  - src/hooks/warehouse/**
  - src/components/sidebar/SidebarFooterNav.tsx
  - src/components/sidebar/__tests__/**
  - src/i18n/**
  - REPORT_PGR24-ISCR.md
owns_source: "클로드 확인(11-09 20:30) — TransactionsContent.tsx:9 와 BranchTransferContent.tsx:12 가 WarehousePending('준비 중')만 그림. 서버 POST /api/v2/inventory/movements(src/app/api/v2/inventory/movements/route.ts:5)·stock-receipts 존재. SidebarFooterNav.tsx:68-79 가 시스템설정 메뉴를 권한 확인 없이 그림(E2E 검수). 핵심 경로 E2E 시험 tests/e2e/critical(레인 pgr22-e2ecp)의 기대 실패 지점 stock-flow:28·branch-transfer:16·login-menu:23."
verify: "npx tsc --noEmit && npx vitest run && npx vitest run -c vitest.ui.config.mts"
attempt: 2
prior_failure:
  - "1차: v2Mutate 에 companyId 를 안 넘겨 실서버 400 — UI 시험이 x-company-id 를 단언하지 않아 거짓 통과. i18n 키를 import 안 되는 새 파일(src/i18n/warehouseMessages.ts)에 넣음 — 실제 사전은 src/locales/*.json. 시스템설정 메뉴가 hasPermission 대신 역할 직접 비교."
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이. 설계 문서는 읽지 마라. 비밀값 출력 금지.
**기능을 지우거나 503 으로 바꾸거나 시험 경로를 피하게 해서 통과시키는 것 금지(사장님 지시). 서버 API 는 바꾸지 마라 — 화면을 기존 API 에 맞춘다. API 가 부족하면 파일:줄과 필요한 것을 REPORT 에 적고 그 부분만 남긴다.**

## 할 일
1. **실패하는 UI 시험 먼저**(src/components/warehouse/__tests__, src/components/sidebar/__tests__): (a) 입출고 화면에서 품목·창고·수량·유형(입고/출고) 입력 → 저장 버튼 → POST /api/v2/inventory/movements 가 멱등키 헤더와 함께 1회 호출되고 성공 후 목록이 다시 불러와진다, 수량 0·음수·빈 품목은 전송하지 않는다 (b) 지점 이동 화면에서 출발·도착 지점·품목·수량 입력 → 1회 호출, 같은 지점 선택은 막는다, 연타해도 1회 (c) 시스템설정 메뉴는 설정 권한이 없는 지점 직원에게 안 보이고 회사 관리자에게 보인다.
2. 화면 구현: 역할·라벨로 찾을 수 있게(label 연결, button 이름) 하고, i18n 사전(ko·en)에 문구 추가. 엑셀 붙여넣기·오프라인 동기화는 이번 범위 밖 — 그 부분만 '준비 중' 안내를 남기되 입력 폼은 실제로 동작해야 한다.
3. 메뉴 권한은 기존 권한 훅(사이드바의 다른 메뉴가 쓰는 것)을 재사용. 서버가 막는 것과 별개로 화면에서도 숨긴다.
4. 검증: verify 원문 요약 줄을 REPORT 최종 검증 절에. 가능하면 레인 A:/lanes/pgr22-e2ecp 의 tests/e2e/critical 3 spec 이 이 화면에서 어디까지 가는지 메모(실행 환경이 없으면 미실행으로).

## 보정 (attempt 2) — 이 절만 하면 된다. 원인은 클로드가 확정했다
1. **실패하는 시험 먼저**: (a) 폼 POST 시험 3곳(입고·출고·이동)에 `request.headers.get('x-company-id') === '11111111-1111-4111-8111-111111111111'`(목 /me 의 소속 회사 id — 시험 파일의 목에서 확인) 단언과 POST 건수 `filter(...).length === 1` 단언 (b) 입력 검증을 `it.each` 3건으로: 빈 품목+수량 5 / 품목+수량 0 / 품목+수량 -1 — 각각 POST 0건 (c) `Number.isFinite` 검사: 수량 '1e309' → POST 0건 (d) TransactionsContent·BranchTransferContent 시험에 "저장 성공 → /api/v2/r/stock-movements GET 횟수 증가 + 새 행 표시".
2. `src/components/warehouse/StockMovementForm.tsx:47-64` 와 `BranchTransferForm.tsx:52-61`: `const scope = useWarehouseScope()`(src/hooks/warehouse/useWarehouseScope.tsx:23-41 — 경계 안에서 상속)를 부르고 v2Mutate 에 `companyId: scope.companyId, branchId: scope.branchId` 를 넘긴다. `!scope.enabled` 면 제출 버튼 비활성. **v2 클라이언트(src/lib/v2/client.ts)가 회사를 자동으로 고르게 고치는 것 금지(공용·owns 밖).**
3. 멱등키 재사용: 같은 입력으로 재제출(응답 실패 후 재클릭)하면 같은 키를 쓰도록 폼에 useRef 로 키를 보관하고, 성공하거나 입력이 바뀔 때만 새로 만든다. v2Mutate 가 키를 받는 옵션이 있으면 그것을 쓰고, 없으면 이 항목은 REPORT 에 "남은 일"로(클라이언트 수정 금지). 시험: 첫 POST 가 네트워크 오류 → 재클릭 → 두 요청의 Idempotency-Key 같음.
4. `src/components/sidebar/SidebarFooterNav.tsx:26-32` 를 `hasPermission(appUser, 'canManageSettings')`(`import { hasPermission } from '@/utils/permissions'` — 정의 src/utils/permissions/clientPermissions.ts:65)로. 기존 시험 3건(__tests__/SidebarFooterNav.ui.test.tsx:48-110) 그대로 통과해야 한다.
5. 번역 키 15개(입출고 관리·입고 등록·재고 이동 실행 등 — 새 파일에서 t() 로 쓰는 키 전부)를 `src/locales/ko.json`·`src/locales/en.json` 에 추가하고, 아무도 import 하지 않는 `src/i18n/warehouseMessages.ts` 를 지운다(죽은 파일 정리 — 기능 삭제 아님).
6. 검증: tsc, 단위 전체, UI 전체, `node scripts/check_i18n.js`(또는 package.json 의 i18n 검사 스크립트). 요약 줄 원문을 REPORT 에. **금지: 시험의 가짜 fetch 가 헤더 없이도 201 을 주는 구조 유지 — 헤더 없으면 400 을 돌려주게 목을 바꿔라.**
