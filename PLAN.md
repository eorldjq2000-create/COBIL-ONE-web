---
intent: "PGR29-LG — 통합 브랜치 line-guard FAIL(200줄 초과 3파일)을 동작·단언 변경 없이 파일 분할로 해소한다."
risk: low
bundle: "줄 수 래칫 회복 — 재고 화면 병합(1361c411)이 만든 초과 3건."
owns:
  - src/components/warehouse/StockMovementForm.tsx
  - src/components/warehouse/stockMovementForm/**
  - src/components/warehouse/__tests__/BranchTransferForm.ui.test.tsx
  - src/components/warehouse/__tests__/BranchTransferForm.*.ui.test.tsx
  - src/components/warehouse/__tests__/StockMovementForm.ui.test.tsx
  - src/components/warehouse/__tests__/StockMovementForm.*.ui.test.tsx
  - src/components/warehouse/__tests__/warehouseFormTestSupport.ts
  - REPORT_PGR29-LG.md
owns_source: "클로드 확인(11-10 04:00) — node scripts/harness/line-guard.mjs: StockMovementForm.tsx 203줄, __tests__/BranchTransferForm.ui.test.tsx 307줄, __tests__/StockMovementForm.ui.test.tsx 287줄, 기준선 0."
verify: "node scripts/harness/line-guard.mjs && npx tsc --noEmit && npx vitest run -c vitest.ui.config.mts src/components/warehouse"
attempt: 1
open:
  - none
---

포그라운드로만. 하위 에이전트 금지. 커밋하지 마라. BOM 없이.
**금지: 단언·시험 케이스 삭제, 기대값 변경, 시험 제한 시간 변경, 기능 코드 삭제, 줄을 합쳐 한 줄을 길게 만드는 편법(가독성 유지).**

## 할 일
1. 분할 전 `npx vitest run -c vitest.ui.config.mts src/components/warehouse` 의 시험 개수(Tests N passed) 원문을 REPORT 에 적는다.
2. `StockMovementForm.tsx`(203줄): 검증 함수·멱등키 보관 로직을 `src/components/warehouse/stockMovementForm/` 아래 순수 함수 파일로 빼서 200줄 이하로. 동작 동일.
3. 시험 2파일: 공용 목·렌더 헬퍼를 `__tests__/warehouseFormTestSupport.ts` 로 빼고, 케이스를 주제별 새 파일(예: `StockMovementForm.validation.ui.test.tsx`, `BranchTransferForm.submit.ui.test.tsx`)로 나눈다. 각 파일 200줄 이하. 케이스는 한 개도 빠지면 안 된다.
4. 분할 뒤 같은 명령의 시험 개수가 1번과 **같거나 많은지** 원문 비교를 REPORT 에. line-guard·tsc 원문.
