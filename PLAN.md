---
intent: "PGR24-ISCR — '준비 중'으로 막힌 재고 입출고 생성 화면과 지점 간 이동 화면을 기존 v2 재고 API 로 실제 연결하고, 시스템설정 메뉴를 권한 있는 사람에게만 보이게 한다(핵심 경로 E2E 3종의 전제)."
risk: medium
bundle: "핵심 경로 E2E(stock-flow·branch-transfer·login-menu)가 기다리는 화면 3건을 한 계약으로."
owns:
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
attempt: 1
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
