# REPORT PGR3-2 — 영업·구매·무역 자원 등록

## 1. 수정 파일 (모두 owns 범위)
- src/server/resources/domains/sales_purchase.ts (집계 salespurchaseResources), sales_purchase_common.ts (열 타입 도우미), sales_purchase_sales.ts, sales_purchase_sales_orders.ts, sales_purchase_purchase.ts, sales_purchase_purchase_orders.ts, sales_purchase_trade.ts
- tests/pg/pgr3_2_registry.test.ts, tests/pg/pgr3_2_flow.test.ts, tests/pg/fixtures/pgr3_2_seed.ts
- _prod_batches/PGR3-2/COMMIT_MSG.txt, REPORT_PGR3-2.md
- 이전 실행이 남긴 미완성 sales_purchase_sales.ts 는 읽어 보니 도우미 없이 286줄, 하위 행 readOnly 규칙(②)·numeric 정밀도(sales_order_line 은 0002 에서 (28,6)/(28,4) 로 확장) 미반영이라 도우미 기반으로 다시 썼다.

## 2. 등록 수
- 자원 25개 / 지도 5·6·19절 테이블 25개 (5절 9 + 6절 10 + 19절 6). 빠뜨린 테이블: 없음(EXCLUDED_TABLES = []).
- index.ts 는 건드리지 않았다(통합 계약이 salespurchaseResources 를 import).

## 3. readOnly (7개)
- sales_order_line, sales_fulfillment_link, sales_return_line, purchase_requisition_line, purchase_order_line (② 확정 상태 문서의 하위 행), purchase_match, landed_cost_allocation (③ 대사·배부 결과 성격 — 지도에 "결과"라 적힌 이름 규칙은 아니나 계산 엔진이 쓰는 행이라 보수적으로 막음; sales_fulfillment_link 도 출하가 만드는 연결행이라 포함).
- tax_unit_id NOT NULL 표는 이 레인에 없다(전부 nullable).

## 4. 지도와 스키마가 어긋난 곳
- 간선은 지도와 전부 일치(예외 0). 지도에 상태 줄이 없는 표: sales_target(기본 ACTIVE), sales_contract(DRAFT, check 에 ACTIVE 등 있으나 지도에 전이 없음 → transitions 없음), request_for_quote(DRAFT), supplier_quote(RECEIVED), letter_of_credit(OPEN), purchase_match(MATCHED). initialStatus 는 표 기본값을 따랐고 status check 는 없거나 일치.
- 지도 "요청 … APPROVED/REJECTED" 등은 표 check 와 일치. 취소는 cancelled_at 방식이라 CANCELLED 상태 전이는 지도에 있는 것(수주·발주)만 둠.
- createSchema 에서 뺀 열: trade_document.source_hash(bytea, hiddenColumns 에 넣음). 수정에서 뺀 확정 금액 열: sales_order·purchase_order 의 supply/tax/total, landed_cost.amount_krw.
- 문서번호 유형: SQ SC SO SR PR PO GR RFQ TD IMS (번호 형식 <유형>-<연도>-<8자리>). docDateColumn 이 없는 문서(RFQ·TD·IMS)는 오늘 KST.
- 참고(범위 밖, 고치지 않음): TD 는 editableStatuses 가 DRAFT 뿐이라 EXTRACTED 단계에서 extracted_fields 를 PATCH 할 수 없다(계약 규칙대로).

## 5. 시험
- pgr3_2_registry (ⓐ~ⓗ 6개), pgr3_2_flow (수주·발주·수입선적 흐름 3 + 서버열 400·타사 404·read 403·readOnly 405·민감열 숨김 5).

## 6. git log --oneline -10
a39d740a feat(resources): PGR3-2 구매 6절 자원 등록(요청·RFQ·발주·입고·대사)
0815712c feat(resources): PGR3-2 영업 5절 자원 등록(견적·계약·수주·반품·영업목표)
2af7b4d2 docs(resources): PGR3-0c 작업 완료 보고서 작성
6f953032 fix(resources): PGR3-0c v2/r 라우트 핸들러 params 타입 단일 Promise 로 통일
33904663 fix(resources): PGR3-0c 민감 열 정규식 숨김 규칙 보강
b754f1a1 fix(resources): PGR3-0c status 없는 테이블 목록 SQL 생성 보정
9459d794 merge: PGR3-0b 통합
fe702638 merge: PGR2G 통합
94f0010e fix(api): PGR2G 오류 원문 노출 제거·params 타입·v2 구독 게이트 등록·환율 null 처리
96b1efde docs(resources): PGR3-0b 작업 완료 보고서 작성

git log -1 --format=%s: (최종 커밋 후 아래 7절 참고)

## 7. verify
전체 vitest.pg·전체 하네스는 지시에 따라 돌리지 않음(클로드가 합칠 때 실행). 실행한 것:
- npx tsc --noEmit -p . → exit 0
- npx vitest run -c vitest.pg.config.mts tests/pg/pgr3_0 tests/pg/pgr3_2_ → Test Files 15 passed (15), Tests 50 passed (50)
  (첫 실행에서 다른 레인과 겹쳐 afterAll cleanup 1건 실패 → 재실행 전부 통과)
- npx eslint src/server tests/pg --max-warnings=0 → exit 0
- node scripts/harness/line-guard.mjs → PASS (200줄 초과 0)
- node scripts/harness/error-leak-guard.mjs → PASS (94/94)
- git diff --name-only --diff-filter=MD 2af7b4d2 -- tests/pg → 빈 출력 / 공통 파일 git diff 빈 출력