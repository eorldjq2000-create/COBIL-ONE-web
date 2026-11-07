---
intent: PGR10-KFIX1 — 화면 연결 K1·K3·K4·K7 검수에서 나온 남은 결함과 KPI 권고를 한 계약으로 묶어 고친다(레인별 보정 2회 한도를 넘기지 않으려고 통합 후 묶음 처리).
risk: medium
bundle: 검수 잔여 결함 7건(K1 1, K4 3, K3 1, K7 2) + 대시보드 권고 1건을 한 계약으로 묶음
owns:
  - src/components/trade/LcForm.tsx
  - src/components/trade/useLcRegistry.ts
  - "src/app/[lang]/orders/trade-docs/__tests__/lc.ui.test.tsx"
  - "src/app/[lang]/production/qc/components/QcContent.tsx"
  - "src/app/[lang]/production/qc/__tests__/**"
  - src/components/qms/tabs/QmsNcrsTab.tsx
  - src/components/costing/MonthlyActualTab.tsx
  - "src/app/[lang]/production/costing/__tests__/**"
  - "src/app/[lang]/production/mrp/components/MrpCreateProductionOrderButton.tsx"
  - src/hooks/offline-sync/flushHelpers.ts
  - src/hooks/offline-sync/processFlush.ts
  - "src/app/[lang]/settings/__tests__/**"
  - src/server/analytics/dashboard.ts
  - tests/pg/pgr7_kpi_dashboard.test.ts
  - REPORT_PGR10-KFIX1.md
owns_source: 클로드 확인(11-08 07:35, rebuild/pgr2-int e998f87c) — 검수 서브에이전트 보고. K1: LcForm.tsx:16·22 applicant 자유 텍스트를 useLcRegistry.ts:81 이 party_id(uuid) 로 보냄, lc.ui.test.tsx:127-129 가 UUID 를 직접 타이핑해 통과. K4: QcContent 가 quality_spec_id 에 selectedOrder.bom_id 를 넣음(다른 의미의 id), QmsNcrsTab NCR 승격이 CAPA 생성 뒤 전이 실패 시 CAPA 가 남음, MonthlyActualTab.tsx:39 catch 가 BigInt 변환 실패를 0 으로 처리. K3: MrpCreateProductionOrderButton.tsx:139 의 json 파싱 실패를 null 로 삼킴. K7: flushHelpers.ts 약 150행 응답 id 없을 때 tx_ 접두 대체 id 를 remapTempIds 로 넣음, 409 충돌 항목이 classifyQueuedAction 에서 건너뛰지 않아 매 flush 마다 재PATCH·토스트 반복. KPI: dashboard.ts total 쿼리가 production_order 에 판매 수주 제외 목록을 씀(결과는 지금 같음).
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.ui.config.mts && npx vitest run -c vitest.pg.config.mts tests/pg/pgr7_kpi_ && node scripts/harness/line-guard.mjs && npx eslint src/components/trade src/components/qms src/components/costing "src/app/[lang]/production" src/hooks/offline-sync src/server/analytics --ext .ts,.tsx --max-warnings=0 && ! grep -nE "catch\(\(\) *=> *(null|0)|tx_\\$" src/components/trade/useLcRegistry.ts "src/app/[lang]/production/qc/components/QcContent.tsx" src/components/qms/tabs/QmsNcrsTab.tsx src/components/costing/MonthlyActualTab.tsx "src/app/[lang]/production/mrp/components/MrpCreateProductionOrderButton.tsx" src/hooks/offline-sync/flushHelpers.ts
attempt: 1
open:
  - none
---

**먼저 A:/lanes/_K_RULES.md 를 끝의 "금지 목록"까지 읽어라.** REPORT 파일 이름은 REPORT_PGR10-KFIX1.md. 포그라운드로만, 하위 에이전트 금지, 커밋·push 금지, BOM 없이. owns 밖 수정 금지, 아래 항목 외 재작성 금지.

## 할 일 (항목마다 시험 1개)
1. K1 신용장 신청인: LcForm 의 applicant 자유 텍스트를 거래처 선택(parties 목록, legal_name 표시·id 값)으로 바꾼다. 미선택이면 제출 비활성. lc.ui.test 를 "목록에서 선택 → 요청 본문 party_id 가 그 id" 로 고친다(UUID 직접 타이핑 단언 제거).
2. K4 QcContent: quality_spec_id 에 bom_id 를 넣지 마라. 검사 기준서(quality-specs 자원)를 선택하게 하고, 미선택이면 제출 비활성. 자원이 없거나 화면에서 고를 수 없으면 그 제출 버튼을 "준비 중".
3. K4 NCR→CAPA 승격: CAPA 생성 후 NCR 전이가 실패하면 만든 CAPA 를 취소(자원의 취소 전이 또는 삭제가 있을 때)하거나, 순서를 바꿔 전이 성공 뒤 CAPA 생성. 어느 쪽이든 실패 시 남는 데이터 0 을 시험으로.
4. K4 MonthlyActualTab:39: BigInt 변환 실패를 0 으로 바꾸지 말고 그 값을 "-" 표시 + 오류 표시.
5. K3 MrpCreateProductionOrderButton.tsx:139: 응답 json 파싱 실패를 null 로 삼키지 말고 오류 토스트.
6. K7 flushHelpers: 응답 id 가 없을 때 tx_ 대체 id 를 만들지 말고 그 항목을 DLQ 로. 409 충돌 항목은 classifyQueuedAction 에서 건너뛰어 다음 flush 에 다시 보내지 않는다(사용자가 해결할 때까지). 시험 2개.
7. KPI dashboard.ts total: production_order 상태에 맞는 제외 목록(생산 주문의 취소 상태)을 쓴다 — 판매 수주 목록을 재사용하지 마라. pgr7_kpi_dashboard 시험이 계속 통과.

## REPORT_PGR10-KFIX1.md
항목별 바꾼 파일:줄, 시험 이름, verify 각 명령 exit code·통과 수 원문.
