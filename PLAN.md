---
intent: PGR10-K2 — 화면 연결 2차 보정(물류 파이프라인·SCM 지표). 1차에서 파이프라인 훅이 옛 상태값으로 걸러 v2 목록이 항상 비고, 금액·남은 수량이 0 으로 지어내지고, SCM 입고대기 지표가 0 고정이다. 실제 v2 상태값·열로 고치거나 "준비 중"으로 바꾼다.
risk: medium
owns:
  - src/hooks/logistics/**
  - src/components/logistics/**
  - "src/app/[lang]/scm/components/**"
  - "src/app/[lang]/scm/__tests__/**"
  - src/components/sales/contracts/ContractDetail.tsx
  - "src/app/[lang]/orders/sales-contracts/__tests__/**"
  - REPORT_PGR10-K2.md
owns_source: 클로드 확인(11-08 11:30, rebuild/pgr10-k2 8758d256) — 검수 서브에이전트 보고 후 직접 읽음. pipelineMappers.ts:4 SHIPPABLE_ORDER_STATUSES 가 WAITING_SHIPMENT·PARTIALLY_SHIPPED·APPROVED, :6 RECEIVABLE_PO_STATUSES 가 APPROVED·PENDING_INBOUND. 실제 v2 상태 전이는 src/server/resources/domains/sales_purchase_sales_orders.ts:49-52(DRAFT→APPROVED→PARTIALLY_FULFILLED→FULFILLED·CANCELLED), sales_purchase_purchase_orders.ts:49-52(DRAFT→ISSUED→PARTIALLY_RECEIVED→RECEIVED·CANCELLED). 금액 열은 두 자원 모두 total_amount_krw(bigint 원 문자열), pipelineMappers.ts:69 는 total_amount 를 num() 으로 읽어 항상 0. useLogisticsPipeline.ts:77 catch 가 console.error 만. ScmDashboardContent.tsx:45 inboundPendingCount 0 고정(60행 데모 모드 분기는 기존 데모 값이라 그대로). ContractDetail.tsx 견적 링크 글자가 quotation_id(uuid) 원문. pipelineMappers.test.ts 는 옛 상태값 기준.
verify: npx tsc --noEmit -p . && npx vitest run -c vitest.ui.config.mts && npx vitest run src/hooks/logistics && node scripts/harness/line-guard.mjs && npx eslint src/hooks/logistics src/components/logistics "src/app/[lang]/scm" src/components/sales/contracts/ContractDetail.tsx --ext .ts,.tsx --max-warnings=0 && ! grep -rnE "WAITING_SHIPMENT|PARTIALLY_SHIPPED|PENDING_INBOUND|inboundPendingCount: 0,|total_amount\b[^_]" src/hooks/logistics src/components/logistics "src/app/[lang]/scm/components" --include=*.ts --include=*.tsx --exclude-dir=__tests__ && ! grep -rnE "0{8}-0{4}-0{4}|\|\| *1\b|catch\(\(\) *=> *null|Number\([^)]*_krw" src/hooks/logistics src/components/logistics "src/app/[lang]/scm/components" src/components/sales/contracts/ContractDetail.tsx --include=*.ts --include=*.tsx --exclude-dir=__tests__
attempt: 2
prior_failure:
  - 옛 Firestore 상태 상수를 그대로 둔 채 v2 목록을 거르게 해 출고·입고 대기 목록이 항상 비었고, 없는 열(total_amount·items)을 0 으로 채워 REPORT 에 "연동 완료"라고 적었다
open:
  - none
---

**먼저 A:/lanes/_K_RULES.md 를 끝의 "금지 목록"까지 읽어라.** REPORT_PGR10-K2.md 는 덮어쓰지 말고 끝에 "## 2차 보정" 절을 덧붙여라. 포그라운드로만, 하위 에이전트 금지, 커밋·push 금지, BOM 없이. owns 밖 수정 금지. 이미 커밋된 1차 작업(견적·계약 화면)은 아래 항목 외 다시 쓰지 마라.

## 할 일 (실패하는 시험 먼저)
0. 새 시험 src/hooks/logistics/__tests__/useLogisticsPipeline.ui.test.tsx(또는 같은 폴더 .test.ts)를 먼저 쓴다: v2 목록 응답에 수주 status APPROVED·PARTIALLY_FULFILLED·DRAFT·FULFILLED 4건, 발주 ISSUED·PARTIALLY_RECEIVED·DRAFT·RECEIVED 4건을 주면 출고 대기 2건·입고 대기 2건이 나온다. 목록 요청이 실패하면 오류 상태(화면 문구 또는 훅 error 값)가 생기고 빈 목록을 성공처럼 보이지 않는다. 금액 total_amount_krw "1234567" 은 문자열 그대로 BigInt 포맷으로 보인다.
1. pipelineMappers.ts: 상태 상수를 위 v2 전이 값으로(수주 APPROVED·PARTIALLY_FULFILLED, 발주 ISSUED·PARTIALLY_RECEIVED). 금액은 total_amount_krw 를 문자열(또는 null)로 — Number 로 바꾸지 마라. 목록에 품목 행이 없어 남은 수량을 모르면 remaining_qty 를 null 로 두고 카드에는 "준비 중"(0 을 그리지 마라). pipelineMappers.test.ts 의 옛 상태값 단언을 새 값으로 고친다(단언 삭제 금지).
2. useLogisticsPipeline.ts: catch 에서 error 상태를 세워 반환하고, LogisticsPipelineBoard 가 그 오류를 보여 준다. 반환 키는 유지하고 error 만 추가.
3. ScmDashboardContent.tsx: 실제 모드의 inboundPendingCount 는 purchase-orders 목록에서 ISSUED·PARTIALLY_RECEIVED 건수를 센다(이미 받은 목록이 있으면 그걸로, 없으면 v2List 한 번 추가). 셀 수 없으면 null 로 두고 "준비 중". 데모 모드 분기는 그대로.
4. ContractDetail.tsx: 견적 링크 글자에 uuid 를 보이지 말고 견적 번호(sales-quotations 의 document_no 류 실제 열 — 자원 정의에서 확인)를, 없으면 "견적 보기".
5. REPORT 2차 절: 1차의 "useLogisticsPipeline 옮김·연동 완료", "scm 옮김" 이 틀렸던 점을 정정하고, ContractDetail 의 품목·조건 표시가 비어 있음을 적는다. 바꾼 파일:줄, 시험 이름, verify 각 명령 exit code·통과 수 원문.
